import { prisma } from "../../db.js";
import { lookupByPhones } from "./phoneMatch.js";
import type { AggregatedStats, PipelineSummary, RepStats } from "../../types.js";

/**
 * Mutates the AggregatedStats produced by the RC aggregator: adds Microsoft +
 * Dynamics dimensions per rep, populates team-level totals, attaches the
 * pipeline summary, and enriches call entries with phone-match contact names.
 *
 * Safe to call even when the Microsoft integration is disconnected — it just
 * returns the input unchanged.
 */
export async function enrichWithMicrosoft(
  orgId: string,
  stats: AggregatedStats,
): Promise<AggregatedStats> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
    },
    select: { status: true },
  });
  if (!integration || integration.status !== "CONNECTED") {
    return stats;
  }

  const windowStart = new Date(stats.windowStart);
  const windowEnd = new Date(stats.windowEnd);

  // Microsoft's email report stores `date` as a calendar date (no time).
  // Postgres compares a DATE column to a TIMESTAMP by truncating the
  // timestamp to a date — which makes the window's first hour leak into the
  // previous calendar day's row (e.g. yesterday's UK window starts 23:00 UTC
  // the day before, dragging in that earlier day's email row). We bypass the
  // problem by computing the user-facing calendar dates in the server's local
  // TZ and re-anchoring them as UTC midnight, so the date<->date comparison
  // is unambiguous.
  const emailStartDate = new Date(
    Date.UTC(
      windowStart.getFullYear(),
      windowStart.getMonth(),
      windowStart.getDate(),
    ),
  );
  const emailEndDate = new Date(
    Date.UTC(
      windowEnd.getFullYear(),
      windowEnd.getMonth(),
      windowEnd.getDate(),
    ),
  );

  const [mappings, msUsers, dynUsers] = await Promise.all([
    prisma.repMapping.findMany({
      where: { organizationId: orgId },
      select: {
        rcExtId: true,
        msObjectId: true,
        dynamicsSystemUserId: true,
        email: true,
      },
    }),
    prisma.microsoftUser.findMany({
      where: { organizationId: orgId },
      select: { msObjectId: true, upn: true },
    }),
    prisma.dynamicsSystemUser.findMany({
      where: { organizationId: orgId },
      select: { dynamicsSystemUserId: true, internalEmailAddress: true },
    }),
  ]);

  // Build lookup: rcExtId -> { msObjectId, msUpn, dynamicsSystemUserId, dynEmail }
  const msUpnById = new Map(msUsers.map((u) => [u.msObjectId, u.upn]));
  const dynEmailById = new Map(
    dynUsers.map((u) => [u.dynamicsSystemUserId, u.internalEmailAddress]),
  );

  type RepLink = {
    msUpn: string | null;
    dynamicsSystemUserId: string | null;
  };
  const rcLink = new Map<string, RepLink>();
  for (const m of mappings) {
    if (!m.rcExtId) continue;
    rcLink.set(m.rcExtId, {
      msUpn: m.msObjectId ? msUpnById.get(m.msObjectId) ?? null : null,
      dynamicsSystemUserId: m.dynamicsSystemUserId ?? null,
    });
  }

  // Fetch all the org's data once, then bucket by rep — avoids N×3 round-trips.
  const [meetings, emailDaily, activities, opportunities] = await Promise.all([
    prisma.microsoftMeeting.findMany({
      where: {
        organizationId: orgId,
        startTime: { gte: windowStart, lte: windowEnd },
      },
      select: { organizerUpn: true, durationMinutes: true },
    }),
    // True per-user-per-day rows from getEmailActivityUserDetail(date=…).
    // Filter by the dashboard's window like every other range-bound metric.
    prisma.microsoftEmailDaily.findMany({
      where: {
        organizationId: orgId,
        date: { gte: emailStartDate, lte: emailEndDate },
      },
      select: { userUpn: true, sentCount: true, receivedCount: true },
    }),
    prisma.dynamicsActivity.findMany({
      where: {
        organizationId: orgId,
        // Use scheduledStart when present; else modifiedOn. Window-filtering
        // here keeps "this week" focused even when the table has more history.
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
        activityTypeCode: true,
      },
    }),
    prisma.dynamicsOpportunity.findMany({
      where: {
        organizationId: orgId,
        // Include any opp that's currently open, OR closed during this window.
        OR: [
          { stateCode: 0 },
          {
            AND: [
              { stateCode: { in: [1, 2] } },
              { actualCloseDate: { gte: windowStart, lte: windowEnd } },
            ],
          },
        ],
      },
      select: {
        dynamicsOpportunityId: true,
        name: true,
        stateCode: true,
        estimatedValue: true,
        actualValue: true,
        ownerSystemUserId: true,
        ownerEmail: true,
        customerId: true,
      },
    }),
  ]);

  // Per-rep accumulators
  const perRep = new Map<
    string,
    {
      meetingsCount: number;
      meetingsMin: number;
      sent: number;
      received: number;
      acts: { phonecall: number; email: number; appointment: number; task: number };
      opps: { open: number; won: number; lost: number; openValue: number; wonValue: number };
    }
  >();

  function bucket(extId: string) {
    let b = perRep.get(extId);
    if (!b) {
      b = {
        meetingsCount: 0,
        meetingsMin: 0,
        sent: 0,
        received: 0,
        acts: { phonecall: 0, email: 0, appointment: 0, task: 0 },
        opps: { open: 0, won: 0, lost: 0, openValue: 0, wonValue: 0 },
      };
      perRep.set(extId, b);
    }
    return b;
  }

  // Build reverse lookups so we can attribute each MS/Dyn row to a rep
  const rcByMsUpn = new Map<string, string>(); // upn (lowercased) -> rcExtId
  const rcByDynId = new Map<string, string>(); // systemuserid -> rcExtId
  for (const [extId, link] of rcLink) {
    if (link.msUpn) rcByMsUpn.set(link.msUpn.toLowerCase(), extId);
    if (link.dynamicsSystemUserId) rcByDynId.set(link.dynamicsSystemUserId, extId);
  }

  for (const m of meetings) {
    const upn = m.organizerUpn.toLowerCase();
    const extId = rcByMsUpn.get(upn);
    if (!extId) continue;
    const b = bucket(extId);
    b.meetingsCount += 1;
    b.meetingsMin += m.durationMinutes;
  }
  for (const e of emailDaily) {
    const upn = e.userUpn.toLowerCase();
    const extId = rcByMsUpn.get(upn);
    if (!extId) continue;
    const b = bucket(extId);
    b.sent += e.sentCount;
    b.received += e.receivedCount;
  }
  for (const a of activities) {
    if (!a.ownerSystemUserId) continue;
    const extId = rcByDynId.get(a.ownerSystemUserId);
    if (!extId) continue;
    const b = bucket(extId);
    const tc = a.activityTypeCode as keyof typeof b.acts;
    if (tc in b.acts) b.acts[tc] += 1;
  }
  for (const o of opportunities) {
    if (!o.ownerSystemUserId) continue;
    const extId = rcByDynId.get(o.ownerSystemUserId);
    if (!extId) continue;
    const b = bucket(extId);
    if (o.stateCode === 0) {
      b.opps.open += 1;
      b.opps.openValue += o.estimatedValue ?? 0;
    } else if (o.stateCode === 1) {
      b.opps.won += 1;
      b.opps.wonValue += o.actualValue ?? o.estimatedValue ?? 0;
    } else if (o.stateCode === 2) {
      b.opps.lost += 1;
    }
  }

  // Merge into RepStats
  const enrichedReps: RepStats[] = stats.reps.map((r) => {
    const b = perRep.get(r.extId);
    if (!b) return r;
    return {
      ...r,
      meetings: { count: b.meetingsCount, totalMinutes: b.meetingsMin },
      email: { sent: b.sent, received: b.received },
      dynamics: { activities: b.acts, opportunities: b.opps },
    };
  });

  // Team totals
  let teamMeetingsCount = 0;
  let teamMeetingsMin = 0;
  let teamSent = 0;
  let teamReceived = 0;
  let teamActs = 0;
  const teamActBreakdown = { phonecall: 0, email: 0, appointment: 0, task: 0 };
  let teamOpen = 0;
  let teamWon = 0;
  let teamLost = 0;
  let teamOpenValue = 0;
  let teamWonValue = 0;
  for (const b of perRep.values()) {
    teamMeetingsCount += b.meetingsCount;
    teamMeetingsMin += b.meetingsMin;
    teamSent += b.sent;
    teamReceived += b.received;
    teamActs += b.acts.phonecall + b.acts.email + b.acts.appointment + b.acts.task;
    teamActBreakdown.phonecall += b.acts.phonecall;
    teamActBreakdown.email += b.acts.email;
    teamActBreakdown.appointment += b.acts.appointment;
    teamActBreakdown.task += b.acts.task;
    teamOpen += b.opps.open;
    teamWon += b.opps.won;
    teamLost += b.opps.lost;
    teamOpenValue += b.opps.openValue;
    teamWonValue += b.opps.wonValue;
  }

  // Pipeline panel — top 5 open opportunities by estimatedValue across the org.
  const topOpenRaw = await prisma.dynamicsOpportunity.findMany({
    where: { organizationId: orgId, stateCode: 0 },
    orderBy: { estimatedValue: "desc" },
    take: 5,
    select: {
      dynamicsOpportunityId: true,
      name: true,
      estimatedValue: true,
      ownerSystemUserId: true,
      customerId: true,
    },
  });
  const ownerNames = await prisma.dynamicsSystemUser.findMany({
    where: {
      organizationId: orgId,
      dynamicsSystemUserId: {
        in: topOpenRaw.map((o) => o.ownerSystemUserId).filter(Boolean) as string[],
      },
    },
    select: { dynamicsSystemUserId: true, fullName: true },
  });
  const ownerById = new Map(ownerNames.map((u) => [u.dynamicsSystemUserId, u.fullName]));
  const customers = await prisma.dynamicsAccount.findMany({
    where: {
      organizationId: orgId,
      dynamicsAccountId: {
        in: topOpenRaw.map((o) => o.customerId).filter(Boolean) as string[],
      },
    },
    select: { dynamicsAccountId: true, name: true },
  });
  const customerById = new Map(customers.map((a) => [a.dynamicsAccountId, a.name]));

  const totalClosed = teamWon + teamLost;
  const pipeline: PipelineSummary = {
    openCount: teamOpen,
    wonCount: teamWon,
    lostCount: teamLost,
    openValue: teamOpenValue,
    wonValue: teamWonValue,
    winRate: totalClosed === 0 ? 0 : teamWon / totalClosed,
    topOpen: topOpenRaw.map((o) => ({
      id: o.dynamicsOpportunityId,
      name: o.name ?? "Untitled",
      estimatedValue: o.estimatedValue ?? 0,
      ownerName: o.ownerSystemUserId ? ownerById.get(o.ownerSystemUserId) ?? null : null,
      customerName: o.customerId ? customerById.get(o.customerId) ?? null : null,
    })),
  };

  // Phone-match call enrichment
  const numbers = stats.calls.flatMap((c) => [c.counterpartyNumber]).filter(Boolean);
  const phoneMatches = await lookupByPhones(orgId, numbers);
  const { toE164 } = await import("./phoneMatch.js");
  const enrichedCalls = stats.calls.map((c) => {
    const key = toE164(c.counterpartyNumber);
    const m = key ? phoneMatches.get(key) ?? null : null;
    return {
      ...c,
      contact: m
        ? {
            type: m.recordType,
            id: m.recordId,
            name: m.recordName,
            parentName: m.parentName,
          }
        : null,
    };
  });

  return {
    ...stats,
    totals: {
      ...stats.totals,
      meetings: { count: teamMeetingsCount, totalMinutes: teamMeetingsMin },
      email: { sent: teamSent, received: teamReceived },
      dynamics: {
        activities: teamActs,
        activityBreakdown: teamActBreakdown,
        opportunitiesOpen: teamOpen,
        opportunitiesWon: teamWon,
        opportunitiesLost: teamLost,
        openValue: teamOpenValue,
        wonValue: teamWonValue,
      },
    },
    reps: enrichedReps,
    calls: enrichedCalls,
    pipeline,
  };
}
