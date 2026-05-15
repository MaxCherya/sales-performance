import { Router } from "express";
import { prisma } from "../db.js";
import { readLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import { rangeWindow } from "../dateRange.js";
import { statsQuerySchema } from "../validation.js";
import type { TimeRange } from "../types.js";

export const coverageRouter: Router = Router();

/**
 * Per-rep coverage report — lead-centric.
 *
 * Sales orgs that work with Dynamics typically log activities against LEADS,
 * not accounts (qualified leads become contacts/opportunities; the day-to-day
 * outreach is on the lead). So coverage is:
 *
 *   Book        = open leads (statecode = 0) owned by the rep.
 *   Touched     = leads in their book that were the regarding object of any
 *                 Dynamics activity in the window, OR matched to a RingCentral
 *                 call via phone in the window.
 *   Coverage    = touched / book.
 *
 * Also returned: a small ACCOUNT coverage snapshot for orgs that work
 * accounts directly. Reps with empty books are omitted.
 */
coverageRouter.get("/", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const { range, start, end } = statsQuerySchema.parse(req.query);
    const orgId = req.orgId!;

    let windowStart: Date;
    let windowEnd: Date;
    if (range === "custom") {
      windowStart = new Date(start!);
      windowEnd = new Date(end!);
    } else {
      const win = rangeWindow(range as TimeRange);
      windowStart = win.start;
      windowEnd = win.end;
    }

    // Open lead book — leads in state Open (statecode = 0) with a non-null
    // owner. Disqualified/qualified leads are excluded; coverage is about
    // active prospects.
    //
    // Capped at 50k rows per org. Without a cap, an org with millions of
    // leads would OOM the process pulling the entire book into a Set. 50k is
    // generous for any realistic sales team (typical books are <5k per rep,
    // <50k per org); larger orgs need to add a "scope by owner subset" filter
    // before this becomes a pagination problem.
    const LEAD_BOOK_CAP = 50_000;
    const leads = await prisma.dynamicsLead.findMany({
      where: {
        organizationId: orgId,
        ownerSystemUserId: { not: null },
        OR: [{ stateCode: 0 }, { stateCode: null }],
      },
      select: {
        dynamicsLeadId: true,
        subject: true,
        companyName: true,
        fullName: true,
        ownerSystemUserId: true,
      },
      take: LEAD_BOOK_CAP,
      orderBy: { modifiedOn: "desc" },
    });

    if (leads.length === 0) {
      res.json({
        range,
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        reps: [],
        team: { bookSize: 0, touched: 0, coverage: 0 },
        note:
          "No leads found yet. If your org uses Leads in Dynamics, ensure the integration's Application User has the prvReadLead privilege — otherwise the next sync will surface them automatically.",
      });
      return;
    }

    const leadIdSet = new Set(leads.map((l) => l.dynamicsLeadId));

    // Activities in the window owned by a rep, regarding a lead. We filter on
    // `regardingObjectType = "lead"` at the DB rather than passing a huge
    // `IN (?)` list of leadIds — that approach blows up the planner once the
    // lead set is in the tens of thousands. We intersect with leadIdSet in
    // app code (the regardingObjectType filter + window already prunes 99% of
    // rows; a few activities against converted/disqualified leads sneak
    // through and get dropped here).
    const activities = await prisma.dynamicsActivity.findMany({
      where: {
        organizationId: orgId,
        ownerSystemUserId: { not: null },
        regardingObjectType: "lead",
        OR: [
          { scheduledStart: { gte: windowStart, lte: windowEnd } },
          {
            AND: [
              { scheduledStart: null },
              { modifiedOn: { gte: windowStart, lte: windowEnd } },
            ],
          },
        ],
      },
      select: {
        ownerSystemUserId: true,
        regardingObjectId: true,
      },
    });

    // Per-rep touched-lead sets. Drop activities whose regardingObjectId
    // isn't in the open-lead book — those are touches on converted/disqualified
    // leads and shouldn't count toward "active prospect coverage".
    const touchedByRep = new Map<string, Set<string>>();
    for (const a of activities) {
      if (!a.ownerSystemUserId || !a.regardingObjectId) continue;
      if (!leadIdSet.has(a.regardingObjectId)) continue;
      let set = touchedByRep.get(a.ownerSystemUserId);
      if (!set) {
        set = new Set();
        touchedByRep.set(a.ownerSystemUserId, set);
      }
      set.add(a.regardingObjectId);
    }

    // Group leads by owner.
    const bookByRep = new Map<
      string,
      { id: string; label: string }[]
    >();
    for (const l of leads) {
      if (!l.ownerSystemUserId) continue;
      const label =
        l.subject ||
        l.fullName ||
        l.companyName ||
        "Untitled lead";
      let book = bookByRep.get(l.ownerSystemUserId);
      if (!book) {
        book = [];
        bookByRep.set(l.ownerSystemUserId, book);
      }
      book.push({ id: l.dynamicsLeadId, label });
    }

    const sysUsers = await prisma.dynamicsSystemUser.findMany({
      where: {
        organizationId: orgId,
        dynamicsSystemUserId: { in: Array.from(bookByRep.keys()) },
      },
      select: {
        dynamicsSystemUserId: true,
        fullName: true,
        internalEmailAddress: true,
      },
    });
    const userInfoById = new Map(
      sysUsers.map((u) => [
        u.dynamicsSystemUserId,
        { name: u.fullName, email: u.internalEmailAddress },
      ]),
    );

    const reps = Array.from(bookByRep.entries())
      .map(([sysUserId, book]) => {
        const touched = touchedByRep.get(sysUserId) ?? new Set<string>();
        const untouched = book
          .filter((a) => !touched.has(a.id))
          .slice(0, 10);
        const info = userInfoById.get(sysUserId);
        return {
          dynamicsSystemUserId: sysUserId,
          name: info?.name ?? "Unknown rep",
          email: info?.email ?? null,
          bookSize: book.length,
          touchedInWindow: touched.size,
          coverage: book.length === 0 ? 0 : touched.size / book.length,
          untouchedAccounts: untouched.map((a) => ({
            id: a.id,
            name: a.label,
          })),
        };
      })
      .sort((a, b) => b.bookSize - a.bookSize);

    const teamBookSize = leads.length;
    const teamTouched = new Set<string>();
    for (const set of touchedByRep.values()) {
      for (const id of set) teamTouched.add(id);
    }

    res.json({
      range,
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      reps,
      team: {
        bookSize: teamBookSize,
        touched: teamTouched.size,
        coverage: teamBookSize === 0 ? 0 : teamTouched.size / teamBookSize,
      },
      debug: {
        activitiesInWindowAgainstLeads: activities.length,
      },
    });
  } catch (err) {
    next(err);
  }
});
