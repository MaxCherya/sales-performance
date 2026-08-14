import { prisma } from "./db.js";
import { rangeWindow } from "./dateRange.js";
import { getOrgRawCalls, getHealth } from "./cache.js";
import { isInternalCall, pickRepExtensionId } from "./aggregator.js";
import type { TimeRange } from "./types.js";

// ─── types ────────────────────────────────────────────────────────────────────

export interface KpiTotals {
  calls: number;              // external outbound only
  callTalkSec: number;
  meetings: number;           // meetings ACTUALLY joined (from Graph attendance where available)
  meetingsScheduled: number;  // meetings on the calendar (not declined)
  meetingMin: number;         // actual attended minutes
  meetingMinScheduled: number; // scheduled minutes
  connectRate: number;        // connected / attempted (external outbound)
  repsActive: number;         // group members with ≥1 call or ≥1 attended meeting in window
}

export interface KpiRep {
  extId: string;
  msObjectId: string | null;
  name: string;
  initials: string;
  calls: number;
  callTalkSec: number;
  meetings: number;              // attended count
  meetingsScheduled: number;     // calendar count
  meetingMin: number;            // attended minutes
  meetingMinScheduled: number;   // scheduled minutes
  attendanceRate: number;        // attended / scheduled (0..1) — meetings only
  connectRate: number;
}

export interface KpiDataQuality {
  // RC in-memory cache state. tokenValid=false → RC integration failing.
  // rawCallsCount=0 with tokenValid=true → probably rate-limited or the
  // range has no calls; UI can distinguish via callCacheAgeMs.
  rcTokenValid: boolean;
  rcRawCallsCount: number;
  rcCallCacheAgeMs: number | null; // null when no snapshot has ever landed
  // What fraction of counted meetings had real Graph attendance data
  // (vs. calendar-fallback). Low % = numbers still refining.
  meetingsWithAttendance: number;
  meetingsTotal: number;
  attendanceCoveragePct: number; // 0..1
}

export interface GroupKpiResponse {
  group: { id: string; name: string; color: string; memberCount: number };
  range: TimeRange;
  windowStart: string;
  windowEnd: string;
  totals: KpiTotals;
  leaderboard: KpiRep[];
  // Static benchmark shipped with the response so the UI doesn't have to
  // hard-code it in two places. Currently 300 min/day per rep (per the
  // commercial team's target). Wire this to an org setting later if needed.
  meetingMinBenchmarkPerRep: number;
  dataQuality: KpiDataQuality;
  // Only populated when the caller passes ?debug=1. Lets the audit script /
  // browser DevTools verify every counted item, per-rep.
  debug?: KpiDebugPerRep[];
}

export interface KpiDebugPerRep {
  extId: string;
  msObjectId: string | null;
  name: string;
  calls: {
    counted: Array<{
      id: string;
      startTime: string;
      duration: number;
      to: string | null;
      result: string;
    }>;
    skippedInternal: number;
    skippedNotInGroup: number;
    skippedNoExtension: number;
  };
  meetings: {
    // Meetings the rep ACTUALLY joined (per attendance report, or per
    // calendar+not-declined if attendance data isn't available yet).
    attended: Array<{
      id: string;
      subject: string | null;
      startTime: string;
      durationMinutes: number;
      // Where the attendance decision came from.
      source: "attendance_report" | "calendar_no_decline";
      secondsAttended?: number;
      joinCount?: number;
    }>;
    // On the calendar but confirmed did NOT join (attendance report shows
    // them missing, or their response was declined).
    missed: Array<{
      id: string;
      subject: string | null;
      startTime: string;
      reason: "declined" | "no_show";
    }>;
  };
}

// ─── attendee JSON shape (kept in sync with server/integrations/microsoft/sync.ts) ──
interface AttendeeJson {
  name: string | null;
  email: string | null;
  type: string;
  response?: "none" | "organizer" | "tentativelyAccepted" | "accepted" | "declined" | "notResponded";
  msObjectId?: string | null;
}

interface AttendanceJson {
  upn: string | null;
  msObjectId: string | null;
  displayName: string | null;
  role: string;
  secondsAttended: number;
  joinCount: number;
  firstJoinedAt: string | null;
  lastLeftAt: string | null;
}

function attendeeArray(raw: unknown): AttendeeJson[] {
  return Array.isArray(raw) ? (raw as AttendeeJson[]).filter((x) => !!x && typeof x === "object") : [];
}

function attendanceArray(raw: unknown): AttendanceJson[] {
  return Array.isArray(raw) ? (raw as AttendanceJson[]).filter((x) => !!x && typeof x === "object") : [];
}

// Threshold below which we treat a join as accidental (someone popped in for
// 30 seconds, realized they had the wrong meeting, popped out). 60s balances
// "actually attended some of the meeting" against "just clicked the link".
const MIN_ATTENDANCE_SEC = 60;

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "??";
  if (parts.length === 1) return (parts[0]!.slice(0, 2) || "??").toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

// A meeting "counts" as attended UNLESS the rep explicitly declined it.
//
// Rationale: in practice reps almost never click Accept — the invite auto-
// populates their calendar and they attend. The only signal that means "did
// not attend" is an explicit `declined`. Everything else (`accepted`,
// `organizer`, `tentativelyAccepted`, `notResponded`, `none`) is either
// positive signal or "on their calendar, not declined" → count it.
//
// Under-count risk (false negatives from strict filtering) matters more here
// than the rare false-positive of a no-show.
function repDidAttend(a: AttendeeJson | undefined): boolean {
  // No attendee entry means the row-owner is the organizer of the meeting;
  // organizers attend by definition.
  if (!a) return true;
  return a.response !== "declined";
}

// ─── main entry ───────────────────────────────────────────────────────────────

export async function computeGroupKpis(
  orgId: string,
  groupId: string,
  range: TimeRange,
  options: { debug?: boolean; customStart?: Date; customEnd?: Date } = {},
): Promise<GroupKpiResponse | null> {
  // 1. Resolve the group + its member RC extension IDs. If the group doesn't
  //    exist, return null (route -> 404).
  const doc = await prisma.organizationGroups.findUnique({
    where: { organizationId: orgId },
    select: { doc: true },
  });
  const groups = (doc?.doc as { groups?: Array<{ id: string; name: string; color?: string; memberExtIds?: string[] }> } | null)?.groups ?? [];
  const g = groups.find((x) => x.id === groupId);
  if (!g) return null;
  const memberExtIds = new Set((g.memberExtIds ?? []).map(String));

  // Custom range comes in as caller-supplied bounds; every other range is
  // computed from `now`. Same shape either way so the rest of the function
  // doesn't branch.
  const window = range === "custom"
    ? {
        start: options.customStart!,
        end: options.customEnd!,
        includeHourly: false,
        maxPages: 40,
        isLive: false,
        freshMs: 0,
      }
    : rangeWindow(range);
  if (range === "custom" && (!options.customStart || !options.customEnd)) {
    return null;
  }

  // 2. Load rep mappings so we can join RC ext → MS object → display name in
  //    one place, and know which meetings to attribute to which rep.
  //    ALSO honour retired ext ids (rep changed extension) and MS object
  //    aliases (shared mailbox / dual identity).
  const mappings = await prisma.repMapping.findMany({
    where: {
      organizationId: orgId,
      OR: [
        { rcExtId: { in: [...memberExtIds] } },
        { retiredRcExtIds: { hasSome: [...memberExtIds] } },
      ],
    },
    select: {
      displayName: true,
      rcExtId: true,
      msObjectId: true,
      msObjectIdAliases: true,
      retiredRcExtIds: true,
    },
  });
  // ext id (primary or retired) → mapping row. Reverse lookups.
  const mappingByExtId = new Map<string, (typeof mappings)[number]>();
  for (const m of mappings) {
    if (m.rcExtId) mappingByExtId.set(m.rcExtId, m);
    for (const ext of m.retiredRcExtIds ?? []) mappingByExtId.set(ext, m);
  }
  // All Entra IDs (primary + aliases) that belong to any group member.
  const memberMsObjectIds = new Set<string>();
  for (const m of mappings) {
    if (m.msObjectId) memberMsObjectIds.add(m.msObjectId);
    for (const alias of m.msObjectIdAliases ?? []) memberMsObjectIds.add(alias);
  }

  // 3. Pull calls from the in-memory RC cache and filter to external outbound
  //    made by a group member during the window.
  const rawCalls = getOrgRawCalls(orgId);
  const windowStartMs = window.start.getTime();
  const windowEndMs = window.end.getTime();
  const callsInWindow = rawCalls.filter((c) => {
    const t = new Date(c.startTime).getTime();
    return t >= windowStartMs && t <= windowEndMs;
  });

  // Per-rep tallies keyed by extId. We track attended (from Graph attendance
  // report where available) and scheduled (from calendar) as separate
  // counters — the UI shows both.
  const perRep = new Map<string, {
    calls: number;
    callTalkSec: number;
    connected: number;
    attempted: number;
    meetings: number;              // attended
    meetingMin: number;            // attended min
    meetingsScheduled: number;
    meetingMinScheduled: number;
  }>();
  const initRep = (extId: string) => {
    let r = perRep.get(extId);
    if (!r) {
      r = {
        calls: 0, callTalkSec: 0, connected: 0, attempted: 0,
        meetings: 0, meetingMin: 0,
        meetingsScheduled: 0, meetingMinScheduled: 0,
      };
      perRep.set(extId, r);
    }
    return r;
  };

  // Optional debug capture — everything we count, and why we skip.
  const debugByExt = new Map<string, KpiDebugPerRep>();
  const initDebug = (extId: string): KpiDebugPerRep => {
    let d = debugByExt.get(extId);
    if (!d) {
      const m = mappingByExtId.get(extId);
      d = {
        extId,
        msObjectId: m?.msObjectId ?? null,
        name: m?.displayName ?? `Ext ${extId}`,
        calls: { counted: [], skippedInternal: 0, skippedNotInGroup: 0, skippedNoExtension: 0 },
        meetings: { attended: [], missed: [] },
      };
      debugByExt.set(extId, d);
    }
    return d;
  };
  if (options.debug) {
    for (const extId of memberExtIds) initDebug(extId);
  }

  // Ext ids that count as "belonging to a group member" — primary group
  // members' extensions plus any RETIRED extensions those same members used
  // to have. Calls made under a retired ext still credit the current rep.
  const attributableExtIds = new Set<string>(memberExtIds);
  for (const m of mappings) {
    for (const ret of m.retiredRcExtIds ?? []) attributableExtIds.add(ret);
  }

  for (const c of callsInWindow) {
    if (c.direction !== "Outbound") continue;
    if (isInternalCall(c)) {
      // Skipped internal — no useful per-rep attribution.
      continue;
    }
    // Reuse the aggregator's rep-attribution helper so KPI numbers stay in
    // lock-step with the leaderboard on the main /api/stats path. It walks
    // legs, which our earlier inline version didn't — RC often puts the
    // acting rep on a leg (transfers, ring groups).
    const actingExt = pickRepExtensionId(c);
    if (!actingExt) continue;
    if (!attributableExtIds.has(actingExt)) continue;
    // Attribute to the rep's PRIMARY extension so aliases roll up correctly.
    const primaryExt = mappingByExtId.get(actingExt)?.rcExtId ?? actingExt;
    const bucket = initRep(primaryExt);
    bucket.calls += 1;
    bucket.attempted += 1;
    if (c.duration > 0) {
      bucket.connected += 1;
      bucket.callTalkSec += c.duration;
    }
    if (options.debug) {
      initDebug(primaryExt).calls.counted.push({
        id: c.id,
        startTime: c.startTime,
        duration: c.duration,
        to: c.to?.phoneNumber ?? c.to?.name ?? null,
        result: c.result,
      });
    }
  }

  // 4. Meetings: each row in microsoft_meeting represents ONE synced
  //    calendar's view of an event (the sync writes one row per attendee-
  //    whose-calendar-we-fetched). The row's `organizerObjectId` column is
  //    actually the CALENDAR OWNER (misnomer from the initial migration;
  //    would be a table rename in a real project). So the row-owner IS the
  //    rep we should credit.
  //
  //    Query: rows where the calendar owner is a group member, in-window.
  //    Then check the owner's own attendee entry to see if they declined —
  //    if not, count the meeting for them.
  //
  //    Note we deliberately do NOT filter by hasExternalAttendee — in
  //    practice sales orgs use booking-link tools where the prospect never
  //    actually appears in the attendee list (their name lives in the
  //    subject). Filtering to "has external attendee" would exclude every
  //    Discovery / Onboarding call held via a booking link. If you need to
  //    exclude pure internal syncs later, do it in the UI with a toggle.
  //
  //    This model naturally:
  //     • counts recurring meetings per occurrence (one row per occurrence)
  //     • avoids double-counting when both Alice and Bob synced the same
  //       event (each has their own row, each attributed to themselves once)
  //     • avoids under-counting due to `response: none` on non-owner attendees
  // Meeting window semantics: for a "so far" range (today / week), include
  // meetings that have STARTED by now. Future meetings scheduled later today
  // are skipped — they haven't happened yet. Ended-vs-started is a judgment
  // call; started matches the intuition of "in progress or done".
  const meetingWindowEnd = new Date(Math.min(window.end.getTime(), Date.now()));

  const meetingRows = memberMsObjectIds.size === 0
    ? []
    : await prisma.microsoftMeeting.findMany({
        where: {
          organizationId: orgId,
          startTime: { gte: window.start, lte: meetingWindowEnd },
          organizerObjectId: { in: [...memberMsObjectIds] },
        },
        select: {
          id: true,
          organizerObjectId: true,
          organizerUpn: true,
          subject: true,
          startTime: true,
          endTime: true,
          durationMinutes: true,
          attendees: true,
          attendanceRecords: true,
        },
      });

  // Any Entra ID (primary or alias) that maps back to a rep's primary ext id.
  // This is what turns "meeting owned by sales@vitamanufacture.co.uk" into
  // credit for Obi's real rep record.
  const extByMsObjectId = new Map<string, string>();
  for (const m of mappings) {
    if (!m.rcExtId) continue;
    if (m.msObjectId) extByMsObjectId.set(m.msObjectId, m.rcExtId);
    for (const alias of m.msObjectIdAliases ?? []) extByMsObjectId.set(alias, m.rcExtId);
  }

  let meetingsWithAttendance = 0;
  let meetingsTotal = 0;

  for (const meeting of meetingRows) {
    // Data-hygiene safety net (in addition to sync-time filters): skip
    // meetings with impossible durations that might exist from earlier syncs
    // before we added isCancelled/isAllDay filters.
    if (meeting.durationMinutes <= 0 || meeting.durationMinutes > 8 * 60) continue;
    const ownerMsId = meeting.organizerObjectId;
    const ownerUpn = meeting.organizerUpn.toLowerCase();
    const attendees = attendeeArray(meeting.attendees);
    const extId = extByMsObjectId.get(ownerMsId);
    if (!extId) continue;

    // Owner's own calendar entry — if they declined, skip regardless of
    // attendance data (self-declared "not going").
    const ownEntry = attendees.find((a) => a.msObjectId === ownerMsId);
    if (!repDidAttend(ownEntry)) {
      if (options.debug) {
        initDebug(extId).meetings.missed.push({
          id: meeting.id,
          subject: meeting.subject,
          startTime: meeting.startTime.toISOString(),
          reason: "declined",
        });
      }
      continue;
    }

    const bucket = initRep(extId);
    // Always count as scheduled — the meeting is on their calendar and they
    // didn't decline. This gives the "committed to" denominator.
    bucket.meetingsScheduled += 1;
    bucket.meetingMinScheduled += meeting.durationMinutes;

    // Attendance decision: if we have a report, use it. Otherwise fall back
    // to calendar-based attribution.
    const attendance = attendanceArray(meeting.attendanceRecords);
    let attended = false;
    let source: "attendance_report" | "calendar_no_decline" = "calendar_no_decline";
    let secondsAttended = 0;
    let joinCount = 0;

    if (meeting.attendanceRecords !== null && meeting.attendanceRecords !== undefined) {
      // Attendance was fetched. Match by msObjectId first, fall back to UPN.
      const own = attendance.find(
        (a) =>
          (a.msObjectId && a.msObjectId === ownerMsId) ||
          (a.upn && a.upn.toLowerCase() === ownerUpn),
      );
      source = "attendance_report";
      if (own && own.secondsAttended >= MIN_ATTENDANCE_SEC) {
        attended = true;
        secondsAttended = own.secondsAttended;
        joinCount = own.joinCount;
      } else {
        attended = false;
      }
    } else {
      // No attendance data yet (meeting hasn't ended long enough, or attendance
      // sync is behind). Fall back to "on calendar and didn't decline".
      attended = true;
    }

    if (attended) {
      bucket.meetings += 1;
      // Meeting minutes: use actual attended time when available, otherwise
      // scheduled duration. Avoids over-crediting the "actually 5m of a 60m meeting".
      bucket.meetingMin += source === "attendance_report"
        ? Math.round(secondsAttended / 60)
        : meeting.durationMinutes;
      meetingsTotal += 1;
      if (source === "attendance_report") meetingsWithAttendance += 1;
      if (options.debug) {
        initDebug(extId).meetings.attended.push({
          id: meeting.id,
          subject: meeting.subject,
          startTime: meeting.startTime.toISOString(),
          durationMinutes: meeting.durationMinutes,
          source,
          secondsAttended: source === "attendance_report" ? secondsAttended : undefined,
          joinCount: source === "attendance_report" ? joinCount : undefined,
        });
      }
    } else if (options.debug) {
      initDebug(extId).meetings.missed.push({
        id: meeting.id,
        subject: meeting.subject,
        startTime: meeting.startTime.toISOString(),
        reason: "no_show",
      });
    }
  }

  // 5. Assemble leaderboard rows for every member (even if 0 activity — the
  //    dashboard shows the full roster, sorted by activity).
  const leaderboard: KpiRep[] = [];
  for (const extId of memberExtIds) {
    const m = mappingByExtId.get(extId);
    const name = m?.displayName ?? `Ext ${extId}`;
    const b = perRep.get(extId) ?? {
      calls: 0, callTalkSec: 0, connected: 0, attempted: 0,
      meetings: 0, meetingMin: 0,
      meetingsScheduled: 0, meetingMinScheduled: 0,
    };
    const connectRate = b.attempted === 0 ? 0 : b.connected / b.attempted;
    const attendanceRate = b.meetingsScheduled === 0 ? 0 : b.meetings / b.meetingsScheduled;
    leaderboard.push({
      extId,
      msObjectId: m?.msObjectId ?? null,
      name,
      initials: initialsFor(name),
      calls: b.calls,
      callTalkSec: b.callTalkSec,
      meetings: b.meetings,
      meetingsScheduled: b.meetingsScheduled,
      meetingMin: b.meetingMin,
      meetingMinScheduled: b.meetingMinScheduled,
      attendanceRate,
      connectRate,
    });
  }
  leaderboard.sort(
    (a, b) =>
      b.calls - a.calls ||
      b.meetings - a.meetings ||
      b.callTalkSec - a.callTalkSec,
  );

  const totals: KpiTotals = leaderboard.reduce(
    (acc, r) => {
      acc.calls += r.calls;
      acc.callTalkSec += r.callTalkSec;
      acc.meetings += r.meetings;
      acc.meetingsScheduled += r.meetingsScheduled;
      acc.meetingMin += r.meetingMin;
      acc.meetingMinScheduled += r.meetingMinScheduled;
      if (r.calls > 0 || r.meetings > 0) acc.repsActive += 1;
      return acc;
    },
    {
      calls: 0, callTalkSec: 0,
      meetings: 0, meetingsScheduled: 0,
      meetingMin: 0, meetingMinScheduled: 0,
      connectRate: 0, repsActive: 0,
    },
  );
  // Overall connect rate from aggregated numerator/denominator (not the
  // average of per-rep rates) so a rep making 100 calls at 50% doesn't get
  // outweighed by a rep making 2 calls at 100%.
  let sumConnected = 0;
  let sumAttempted = 0;
  for (const b of perRep.values()) {
    sumConnected += b.connected;
    sumAttempted += b.attempted;
  }
  totals.connectRate = sumAttempted === 0 ? 0 : sumConnected / sumAttempted;

  return {
    group: {
      id: g.id,
      name: g.name,
      color: g.color ?? "emerald",
      memberCount: memberExtIds.size,
    },
    range,
    windowStart: window.start.toISOString(),
    windowEnd: window.end.toISOString(),
    totals,
    leaderboard,
    meetingMinBenchmarkPerRep: 300,
    dataQuality: buildDataQuality(orgId, meetingsWithAttendance, meetingsTotal),
    debug: options.debug ? [...debugByExt.values()] : undefined,
  };
}

function buildDataQuality(
  orgId: string,
  meetingsWithAttendance: number,
  meetingsTotal: number,
): KpiDataQuality {
  const health = getHealth(orgId);
  // Cache age for the "today" range is the most recent RC data timestamp we have.
  const todayAge = health.cacheAgeMs.today ?? null;
  const raw = getOrgRawCalls(orgId);
  return {
    rcTokenValid: health.tokenValid,
    rcRawCallsCount: raw.length,
    rcCallCacheAgeMs: todayAge,
    meetingsWithAttendance,
    meetingsTotal,
    attendanceCoveragePct: meetingsTotal === 0 ? 1 : meetingsWithAttendance / meetingsTotal,
  };
}
