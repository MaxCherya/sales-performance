import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { readLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import { env } from "../env.js";
import { rangeWindow } from "../dateRange.js";
import { getOrgMicrosoftClient } from "../integrations/microsoft/poller.js";
import {
  findOnlineMeeting,
  listMeetingTranscripts,
  fetchTranscriptContent,
  listMeetingRecordings,
} from "../integrations/microsoft/graph.js";

export const meetingsRouter: Router = Router();

const meetingIdSchema = z.string().min(1).max(80).regex(/^[\w.-]+$/);
// Graph transcript ids are opaque base64url strings, ~180-250 chars, and
// include `=` padding + occasionally `+`/`/`. Keep the character set strict
// (base64url + padding) so we still reject anything path-shaped, but drop
// the pathological length + word-char-only regex from the first cut.
const transcriptIdSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_\-+/=]+$/);
const rangeSchema = z.enum([
  "today",
  "yesterday",
  "week",
  "month",
  "thisMonth",
  "lastMonth",
  "custom",
]);
const listQuerySchema = z.object({
  range: rangeSchema.optional(),
  start: z.string().datetime().optional(),
  end: z.string().datetime().optional(),
  organizerObjectId: z.string().max(80).optional(),
  organizerUpn: z.string().email().optional(),
  // When true (default), recurring meetings collapse to one row per series
  // (grouped by iCalUId). Pass `series=false` to see every occurrence.
  series: z.enum(["true", "false"]).optional().default("true"),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
const summaryQuerySchema = z.object({
  range: rangeSchema.default("today"),
  start: z.string().datetime().optional(),
  end: z.string().datetime().optional(),
});

interface AttendeeJson {
  name: string | null;
  email: string | null;
  type: string;
}

function attendeeArray(raw: unknown): AttendeeJson[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (x): x is AttendeeJson =>
      !!x && typeof x === "object" && "type" in (x as Record<string, unknown>),
  );
}

// ─── list meetings in a window ───────────────────────────────────────────────
meetingsRouter.get("/", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const q = listQuerySchema.parse(req.query);
    const orgId = req.orgId!;

    let windowStart: Date;
    let windowEnd: Date;
    if (q.start && q.end) {
      windowStart = new Date(q.start);
      windowEnd = new Date(q.end);
    } else {
      const w = rangeWindow(q.range ?? "today");
      windowStart = w.start;
      windowEnd = w.end;
    }

    const rows = await prisma.microsoftMeeting.findMany({
      where: {
        organizationId: orgId,
        startTime: { gte: windowStart, lt: windowEnd },
        ...(q.organizerObjectId ? { organizerObjectId: q.organizerObjectId } : {}),
        ...(q.organizerUpn ? { organizerUpn: q.organizerUpn } : {}),
      },
      orderBy: { startTime: "desc" },
      // When collapsing to series we fetch a larger window and then group;
      // limit applies to the OUTPUT rows below.
      take: q.series === "true" ? Math.max(q.limit ?? 200, 500) : q.limit ?? 200,
      select: {
        id: true,
        organizerObjectId: true,
        organizerUpn: true,
        graphEventId: true,
        subject: true,
        startTime: true,
        endTime: true,
        durationMinutes: true,
        attendeeCount: true,
        attendees: true,
        iCalUId: true,
        joinWebUrl: true,
      },
    });

    const shapeOne = (r: (typeof rows)[number]) => ({
      id: r.id,
      organizerObjectId: r.organizerObjectId,
      organizerUpn: r.organizerUpn,
      graphEventId: r.graphEventId,
      subject: r.subject,
      startTime: r.startTime.toISOString(),
      endTime: r.endTime.toISOString(),
      durationMinutes: r.durationMinutes,
      attendeeCount: r.attendeeCount,
      attendees: attendeeArray(r.attendees).map((a) => ({
        name: a.name,
        email: a.email,
        type: a.type,
      })),
      hasJoinUrl: !!r.joinWebUrl,
      iCalUId: r.iCalUId,
      occurrenceCount: 1,
    });

    if (q.series !== "true") {
      res.json({
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        meetings: rows.map(shapeOne),
      });
      return;
    }

    // Collapse by iCalUId. For each series, the "representative row" is the
    // MOST RECENT occurrence (so subject / attendees / joinWebUrl are current).
    // occurrenceCount surfaces the fact that this row stands in for N events.
    const bySeries = new Map<string, typeof rows>();
    const singletons: typeof rows = [];
    for (const r of rows) {
      if (!r.iCalUId) {
        singletons.push(r);
        continue;
      }
      const arr = bySeries.get(r.iCalUId) ?? [];
      arr.push(r);
      bySeries.set(r.iCalUId, arr);
    }
    const collapsed: ReturnType<typeof shapeOne>[] = [];
    for (const [, arr] of bySeries) {
      // rows are already ordered by startTime desc, so arr[0] is the latest.
      const latest = arr[0]!;
      const shaped = shapeOne(latest);
      shaped.occurrenceCount = arr.length;
      collapsed.push(shaped);
    }
    for (const r of singletons) collapsed.push(shapeOne(r));
    collapsed.sort((a, b) => (a.startTime > b.startTime ? -1 : 1));
    const limited = collapsed.slice(0, q.limit ?? 200);

    res.json({
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      meetings: limited,
    });
  } catch (err) {
    next(err);
  }
});

// ─── per-organizer summary for a range ───────────────────────────────────────
meetingsRouter.get(
  "/summary",
  readLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      const q = summaryQuerySchema.parse(req.query);
      const orgId = req.orgId!;

      let windowStart: Date;
      let windowEnd: Date;
      if (q.range === "custom") {
        if (!q.start || !q.end) {
          res.status(400).json({ error: "custom_range_missing_bounds" });
          return;
        }
        windowStart = new Date(q.start);
        windowEnd = new Date(q.end);
      } else {
        const w = rangeWindow(q.range);
        windowStart = w.start;
        windowEnd = w.end;
      }

      // Aggregate in one query — per-organizer count + total duration.
      const grouped = await prisma.microsoftMeeting.groupBy({
        by: ["organizerObjectId", "organizerUpn"],
        where: {
          organizationId: orgId,
          startTime: { gte: windowStart, lt: windowEnd },
        },
        _count: { _all: true },
        _sum: { durationMinutes: true },
      });

      // Attach display names from MicrosoftUser cache so the UI doesn't have
      // to make a second round-trip.
      const users = await prisma.microsoftUser.findMany({
        where: {
          organizationId: orgId,
          msObjectId: { in: grouped.map((g) => g.organizerObjectId) },
        },
        select: { msObjectId: true, displayName: true, upn: true },
      });
      const displayById = new Map(users.map((u) => [u.msObjectId, u.displayName]));

      const totals = grouped.reduce(
        (acc, g) => {
          acc.count += g._count._all;
          acc.durationMinutes += g._sum.durationMinutes ?? 0;
          return acc;
        },
        { count: 0, durationMinutes: 0 },
      );

      res.json({
        range: q.range,
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        totals,
        organizers: grouped
          .map((g) => ({
            organizerObjectId: g.organizerObjectId,
            organizerUpn: g.organizerUpn,
            displayName: displayById.get(g.organizerObjectId) ?? g.organizerUpn,
            count: g._count._all,
            durationMinutes: g._sum.durationMinutes ?? 0,
          }))
          .sort((a, b) => b.count - a.count),
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── meeting detail (+ CRM linking via attendee emails) ──────────────────────
meetingsRouter.get("/:id", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const id = meetingIdSchema.parse(req.params.id);
    const orgId = req.orgId!;

    const row = await prisma.microsoftMeeting.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!row) {
      res.status(404).json({ error: "not_found" });
      return;
    }

    const attendees = attendeeArray(row.attendees);
    const attendeeEmails = attendees
      .map((a) => a.email?.toLowerCase())
      .filter((e): e is string => !!e);

    // Match attendee emails against internal (rep) users and external CRM
    // records (Dynamics contact/lead, Dynamics account via ownerEmail).
    let internalUpns = new Set<string>();
    let contactByEmail = new Map<string, {
      dynamicsContactId: string;
      fullName: string | null;
      email: string;
      parentAccountId: string | null;
      parentAccountName: string | null;
    }>();
    let leadByEmail = new Map<string, {
      dynamicsLeadId: string;
      fullName: string | null;
      companyName: string | null;
      email: string;
    }>();

    if (attendeeEmails.length > 0) {
      const [msUsers, contacts, leads] = await Promise.all([
        prisma.microsoftUser.findMany({
          where: {
            organizationId: orgId,
            OR: [
              { upn: { in: attendeeEmails, mode: "insensitive" } },
              { mail: { in: attendeeEmails, mode: "insensitive" } },
            ],
          },
          select: { upn: true, mail: true },
        }),
        prisma.dynamicsContact.findMany({
          where: {
            organizationId: orgId,
            email: { in: attendeeEmails, mode: "insensitive" },
          },
          select: {
            dynamicsContactId: true,
            fullName: true,
            email: true,
            parentAccountId: true,
            parentAccountName: true,
          },
        }),
        prisma.dynamicsLead.findMany({
          where: {
            organizationId: orgId,
            email: { in: attendeeEmails, mode: "insensitive" },
          },
          select: {
            dynamicsLeadId: true,
            fullName: true,
            companyName: true,
            email: true,
          },
        }),
      ]);
      internalUpns = new Set([
        ...msUsers.map((u) => u.upn.toLowerCase()),
        ...msUsers
          .map((u) => u.mail?.toLowerCase())
          .filter((v): v is string => !!v),
      ]);
      for (const c of contacts) {
        if (c.email) contactByEmail.set(c.email.toLowerCase(), {
          dynamicsContactId: c.dynamicsContactId,
          fullName: c.fullName,
          email: c.email,
          parentAccountId: c.parentAccountId,
          parentAccountName: c.parentAccountName,
        });
      }
      for (const l of leads) {
        if (l.email) leadByEmail.set(l.email.toLowerCase(), {
          dynamicsLeadId: l.dynamicsLeadId,
          fullName: l.fullName,
          companyName: l.companyName,
          email: l.email,
        });
      }
    }

    // Deep-link into Dynamics for any matched record.
    let dynamicsBaseUrl: string | null = null;
    try {
      const msClient = await getOrgMicrosoftClient(orgId);
      dynamicsBaseUrl = msClient?.dynamicsBaseUrl ?? null;
    } catch {
      /* not fatal — leave null */
    }
    const dynUrlFor = (etn: string, id: string) =>
      dynamicsBaseUrl
        ? `${dynamicsBaseUrl}/main.aspx?etn=${etn}&pagetype=entityrecord&id=${id}`
        : null;

    const enrichedAttendees = attendees.map((a) => {
      const emailLc = a.email?.toLowerCase() ?? null;
      const isInternal = emailLc ? internalUpns.has(emailLc) : false;
      const contact = emailLc ? contactByEmail.get(emailLc) : undefined;
      const lead = emailLc ? leadByEmail.get(emailLc) : undefined;
      return {
        name: a.name,
        email: a.email,
        type: a.type,
        isInternal,
        crm: contact
          ? {
              kind: "contact" as const,
              name: contact.fullName,
              parentName: contact.parentAccountName,
              dynamicsUrl: dynUrlFor("contact", contact.dynamicsContactId),
            }
          : lead
            ? {
                kind: "lead" as const,
                name: lead.fullName,
                parentName: lead.companyName,
                dynamicsUrl: dynUrlFor("lead", lead.dynamicsLeadId),
              }
            : null,
      };
    });

    res.json({
      meeting: {
        id: row.id,
        organizerObjectId: row.organizerObjectId,
        organizerUpn: row.organizerUpn,
        graphEventId: row.graphEventId,
        subject: row.subject,
        startTime: row.startTime.toISOString(),
        endTime: row.endTime.toISOString(),
        durationMinutes: row.durationMinutes,
        attendeeCount: row.attendeeCount,
        hasJoinUrl: !!row.joinWebUrl,
      },
      attendees: enrichedAttendees,
      transcriptsEnabled: env.MS_TRANSCRIPTS_ENABLED,
    });
  } catch (err) {
    next(err);
  }
});

// ─── transcript list (Wave 2, feature-flagged) ───────────────────────────────
meetingsRouter.get(
  "/:id/transcripts",
  readLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (!env.MS_TRANSCRIPTS_ENABLED) {
        res.status(503).json({ error: "transcripts_disabled" });
        return;
      }
      const id = meetingIdSchema.parse(req.params.id);
      const orgId = req.orgId!;

      const row = await prisma.microsoftMeeting.findFirst({
        where: { id, organizationId: orgId },
        select: {
          organizerObjectId: true,
          joinWebUrl: true,
        },
      });
      if (!row) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (!row.joinWebUrl) {
        res.status(409).json({ error: "no_join_url" });
        return;
      }

      const client = await getOrgMicrosoftClient(orgId);
      if (!client) {
        res.status(503).json({ error: "no_integration" });
        return;
      }

      const result = await findOnlineMeeting(
        client,
        row.organizerObjectId,
        row.joinWebUrl,
      );
      if (result.kind === "policy_pending") {
        res.status(403).json({
          error: "policy_pending",
          hint: "The Teams Application Access Policy hasn't been granted to this meeting's organizer yet, or is still propagating (can take up to ~2h after grant). Re-run scripts/grant-teams-transcript-access.ps1 and try again later.",
        });
        return;
      }
      if (result.kind === "not_found") {
        res.status(404).json({
          error: "online_meeting_not_found",
          hint: "This calendar event has no matching Teams onlineMeeting record. Either it wasn't held as a Teams meeting, or the onlineMeeting was purged by Teams retention.",
        });
        return;
      }

      const meeting = result.meeting;
      const [transcripts, recordings] = await Promise.all([
        listMeetingTranscripts(client, row.organizerObjectId, meeting.id),
        listMeetingRecordings(client, row.organizerObjectId, meeting.id),
      ]);

      res.json({
        onlineMeetingId: meeting.id,
        transcripts: transcripts.map((t) => ({
          id: t.id,
          createdDateTime: t.createdDateTime,
        })),
        recordings: recordings.map((r) => ({
          id: r.id,
          createdDateTime: r.createdDateTime,
        })),
      });
    } catch (err) {
      logger.error({ err, orgId: req.orgId }, "meeting_transcripts_list_failed");
      next(err);
    }
  },
);

// ─── transcript content (VTT stream, no persistence) ─────────────────────────
meetingsRouter.get(
  "/:id/transcripts/:transcriptId",
  readLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (!env.MS_TRANSCRIPTS_ENABLED) {
        res.status(503).json({ error: "transcripts_disabled" });
        return;
      }
      const id = meetingIdSchema.parse(req.params.id);
      const transcriptId = transcriptIdSchema.parse(req.params.transcriptId);
      const orgId = req.orgId!;

      const row = await prisma.microsoftMeeting.findFirst({
        where: { id, organizationId: orgId },
        select: {
          organizerObjectId: true,
          joinWebUrl: true,
        },
      });
      if (!row || !row.joinWebUrl) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const client = await getOrgMicrosoftClient(orgId);
      if (!client) {
        res.status(503).json({ error: "no_integration" });
        return;
      }

      const result = await findOnlineMeeting(
        client,
        row.organizerObjectId,
        row.joinWebUrl,
      );
      if (result.kind === "policy_pending") {
        res.status(403).json({ error: "policy_pending" });
        return;
      }
      if (result.kind === "not_found") {
        res.status(404).json({ error: "online_meeting_not_found" });
        return;
      }

      const payload = await fetchTranscriptContent(
        client,
        row.organizerObjectId,
        result.meeting.id,
        transcriptId,
        "text/vtt",
      );
      if (!payload) {
        res.status(404).json({ error: "transcript_content_unavailable" });
        return;
      }

      // Transcripts are literal conversation content — treat like recording
      // audio: never let a proxy or the browser persist a copy.
      res.setHeader("Content-Type", payload.contentType);
      res.setHeader("Cache-Control", "no-store, max-age=0");
      res.end(payload.body);
    } catch (err) {
      logger.error({ err, orgId: req.orgId }, "meeting_transcript_content_failed");
      next(err);
    }
  },
);
