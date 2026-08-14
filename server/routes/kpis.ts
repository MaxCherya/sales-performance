import { Router } from "express";
import { z } from "zod";
import { readLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import { computeGroupKpis } from "../kpi.js";

export const kpisRouter: Router = Router();

const querySchema = z.object({
  group: z.string().min(1).max(80).regex(/^[\w.-]+$/),
  range: z
    .enum([
      "today",
      "yesterday",
      "week",
      "month",
      "quarter",
      "thisMonth",
      "lastMonth",
      "thisYear",
      "lastYear",
      "custom",
    ])
    .default("today"),
  // Only used when range=custom; otherwise ignored.
  start: z.string().datetime().optional(),
  end: z.string().datetime().optional(),
  debug: z.enum(["0", "1"]).optional().default("0"),
});

kpisRouter.get("/", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const q = querySchema.parse(req.query);
    if (q.range === "custom" && (!q.start || !q.end)) {
      res.status(400).json({ error: "custom_range_missing_bounds" });
      return;
    }
    const result = await computeGroupKpis(req.orgId!, q.group, q.range, {
      debug: q.debug === "1",
      customStart: q.start ? new Date(q.start) : undefined,
      customEnd: q.end ? new Date(q.end) : undefined,
    });
    if (!result) {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ─── /api/kpis/series — per-rep daily counts (drives sparklines) ─────────────
const seriesSchema = z.object({
  group: z.string().min(1).max(80).regex(/^[\w.-]+$/),
  metric: z.enum(["calls", "meetings"]).default("calls"),
  days: z.coerce.number().int().min(1).max(30).default(7),
});

kpisRouter.get("/series", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const q = seriesSchema.parse(req.query);

    // Resolve group + rep mapping (mirrors the KPI endpoint's setup — this is
    // fast; we call it every dashboard load).
    const doc = await prisma.organizationGroups.findUnique({
      where: { organizationId: req.orgId! },
      select: { doc: true },
    });
    const groups = (doc?.doc as {
      groups?: Array<{ id: string; memberExtIds?: string[] }>;
    } | null)?.groups ?? [];
    const g = groups.find((x) => x.id === q.group);
    if (!g) {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    const memberExtIds = new Set((g.memberExtIds ?? []).map(String));
    const mappings = await prisma.repMapping.findMany({
      where: {
        organizationId: req.orgId!,
        rcExtId: { in: [...memberExtIds] },
      },
      select: {
        displayName: true,
        rcExtId: true,
        msObjectId: true,
        msObjectIdAliases: true,
      },
    });

    // Build day buckets (local day, most-recent-first).
    const days: { start: Date; end: Date; key: string }[] = [];
    const now = new Date();
    for (let i = q.days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      days.push({
        start: d,
        end,
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      });
    }

    if (q.metric === "meetings") {
      // Meetings: query DB for the window, then bucket by (rep, day).
      const memberMsIds = new Set<string>();
      for (const m of mappings) {
        if (m.msObjectId) memberMsIds.add(m.msObjectId);
        for (const alias of m.msObjectIdAliases ?? []) memberMsIds.add(alias);
      }
      const meetings = await prisma.microsoftMeeting.findMany({
        where: {
          organizationId: req.orgId!,
          organizerObjectId: { in: [...memberMsIds] },
          startTime: {
            gte: days[0]!.start,
            lt: days[days.length - 1]!.end,
          },
          durationMinutes: { gt: 0, lte: 8 * 60 },
        },
        select: {
          organizerObjectId: true,
          startTime: true,
        },
      });
      // Reverse-lookup: msId → primary extId.
      const extByMsId = new Map<string, string>();
      for (const m of mappings) {
        if (!m.rcExtId) continue;
        if (m.msObjectId) extByMsId.set(m.msObjectId, m.rcExtId);
        for (const alias of m.msObjectIdAliases ?? []) extByMsId.set(alias, m.rcExtId);
      }
      const perRep = new Map<string, number[]>();
      for (const m of mappings) {
        if (m.rcExtId) perRep.set(m.rcExtId, new Array(days.length).fill(0));
      }
      for (const meeting of meetings) {
        const extId = extByMsId.get(meeting.organizerObjectId);
        if (!extId) continue;
        const bucketIdx = dayIndex(days, meeting.startTime);
        const arr = perRep.get(extId);
        if (bucketIdx >= 0 && arr) arr[bucketIdx] = (arr[bucketIdx] ?? 0) + 1;
      }
      res.json({ days: days.map((d) => d.key), reps: shapeRepSeries(perRep, mappings) });
      return;
    }

    // metric === "calls": use in-memory RC cache
    const rawCalls = getOrgRawCallsSafe(req.orgId!);
    const perRep = new Map<string, number[]>();
    for (const m of mappings) {
      if (m.rcExtId) perRep.set(m.rcExtId, new Array(days.length).fill(0));
    }
    for (const c of rawCalls) {
      if (c.direction !== "Outbound") continue;
      if (isInternalCallSafe(c)) continue;
      const extId = pickRepExtSafe(c);
      if (!extId) continue;
      const mapping = mappings.find(
        (m) => m.rcExtId === extId,
      );
      if (!mapping || !mapping.rcExtId) continue;
      const bucketIdx = dayIndex(days, new Date(c.startTime));
      const arr = perRep.get(mapping.rcExtId);
      if (bucketIdx >= 0 && arr) arr[bucketIdx] = (arr[bucketIdx] ?? 0) + 1;
    }
    res.json({ days: days.map((d) => d.key), reps: shapeRepSeries(perRep, mappings) });
  } catch (err) {
    next(err);
  }
});

// Inline import to avoid circular route deps.
import { getOrgRawCalls as getOrgRawCallsSafe } from "../cache.js";
import { isInternalCall as isInternalCallSafe, pickRepExtensionId as pickRepExtSafe } from "../aggregator.js";

function dayIndex(
  days: { start: Date; end: Date }[],
  when: Date,
): number {
  const t = when.getTime();
  for (let i = 0; i < days.length; i++) {
    if (t >= days[i]!.start.getTime() && t < days[i]!.end.getTime()) return i;
  }
  return -1;
}

function shapeRepSeries(
  perRep: Map<string, number[]>,
  mappings: Array<{ displayName: string; rcExtId: string | null }>,
) {
  const out: Array<{ extId: string; name: string; series: number[] }> = [];
  for (const m of mappings) {
    if (!m.rcExtId) continue;
    out.push({
      extId: m.rcExtId,
      name: m.displayName,
      series: perRep.get(m.rcExtId) ?? [],
    });
  }
  return out;
}

// ─── /api/kpis/live — meetings happening RIGHT NOW ────────────────────────────
// "Is anyone in a meeting right this minute?" Uses the same group scope as
// the KPI endpoint; returns the meetings whose window contains now, plus the
// owner's name so the UI can render "Alice is in Discovery — Acme".
import { prisma } from "../db.js";

const liveSchema = z.object({
  group: z.string().min(1).max(80).regex(/^[\w.-]+$/),
});

kpisRouter.get("/live", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const q = liveSchema.parse(req.query);

    // Same group resolution as computeGroupKpis. Duplicated to avoid an
    // awkward two-fetch flow — this endpoint is called every 30s and needs
    // to be cheap.
    const doc = await prisma.organizationGroups.findUnique({
      where: { organizationId: req.orgId! },
      select: { doc: true },
    });
    const groups = (doc?.doc as { groups?: Array<{ id: string; memberExtIds?: string[] }> } | null)?.groups ?? [];
    const g = groups.find((x) => x.id === q.group);
    if (!g) {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    const memberExtIds = new Set((g.memberExtIds ?? []).map(String));
    const mappings = await prisma.repMapping.findMany({
      where: { organizationId: req.orgId!, rcExtId: { in: [...memberExtIds] } },
      select: { displayName: true, rcExtId: true, msObjectId: true },
    });
    const memberMsIds = mappings.map((m) => m.msObjectId).filter((x): x is string => !!x);
    const nameByMsId = new Map(mappings.filter((m) => m.msObjectId).map((m) => [m.msObjectId!, m.displayName]));

    if (memberMsIds.length === 0) {
      res.json({ liveMeetings: [] });
      return;
    }

    const now = new Date();
    const rows = await prisma.microsoftMeeting.findMany({
      where: {
        organizationId: req.orgId!,
        organizerObjectId: { in: memberMsIds },
        startTime: { lte: now },
        endTime: { gte: now },
      },
      select: {
        id: true,
        organizerObjectId: true,
        subject: true,
        startTime: true,
        endTime: true,
        durationMinutes: true,
        iCalUId: true,
        attendeeCount: true,
      },
      orderBy: { startTime: "asc" },
    });

    // Dedupe by iCalUId + startTime so a meeting synced from 3 attendees'
    // calendars shows once — but include ALL owner names on the deduped row.
    interface LiveItem {
      subject: string | null;
      startTime: string;
      endTime: string;
      durationMinutes: number;
      attendeeCount: number;
      inMeeting: string[]; // names of group members currently in it
      elapsedMin: number;
      remainingMin: number;
    }
    const bucket = new Map<string, LiveItem>();
    for (const r of rows) {
      const key = `${r.iCalUId ?? r.id}|${r.startTime.toISOString()}`;
      const name = nameByMsId.get(r.organizerObjectId) ?? "";
      let it = bucket.get(key);
      if (!it) {
        it = {
          subject: r.subject,
          startTime: r.startTime.toISOString(),
          endTime: r.endTime.toISOString(),
          durationMinutes: r.durationMinutes,
          attendeeCount: r.attendeeCount,
          inMeeting: [],
          elapsedMin: Math.floor((now.getTime() - r.startTime.getTime()) / 60_000),
          remainingMin: Math.max(0, Math.ceil((r.endTime.getTime() - now.getTime()) / 60_000)),
        };
        bucket.set(key, it);
      }
      if (name && !it.inMeeting.includes(name)) it.inMeeting.push(name);
    }

    res.json({ liveMeetings: [...bucket.values()] });
  } catch (err) {
    next(err);
  }
});
