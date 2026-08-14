import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { logger } from "../../logger.js";
import type { MicrosoftClient } from "./auth.js";
import {
  findOnlineMeeting,
  listAttendanceReports,
  listAttendanceRecords,
  type GraphAttendanceRecord,
} from "./graph.js";

// One flat record per attendee. Persisted as JSON on microsoft_meeting.
export interface AttendanceRecordJson {
  upn: string | null;
  msObjectId: string | null;
  displayName: string | null;
  role: string;
  secondsAttended: number;
  joinCount: number;
  firstJoinedAt: string | null;
  lastLeftAt: string | null;
}

// Only fetch attendance for meetings that ended AT LEAST this long ago —
// Graph takes a few minutes to generate the report after a meeting ends,
// and calling too early gets 404s that we'd then have to re-try.
const MIN_AGE_MS = 5 * 60_000;
// Skip fetching for meetings older than this — Teams retention policies
// typically purge reports at 30-90 days depending on the tenant plan.
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;
// Per-tick batch size — attendance calls are relatively expensive (2 Graph
// calls per meeting), we don't want to hold the sync lock for minutes.
const BATCH_SIZE = 30;

/**
 * Fetch attendance for meetings that ended but don't have attendance yet.
 * Runs on its own scheduler (slower than the main meeting sync since
 * attendance is retrospective).
 */
export async function syncMeetingAttendance(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ processed: number; withAttendance: number; skipped: number; failed: number }> {
  const now = new Date();
  const oldestAllowed = new Date(now.getTime() - MAX_AGE_MS);
  const newestAllowed = new Date(now.getTime() - MIN_AGE_MS);

  // Pull one row per unique (iCalUId, startTime) — same meeting synced from
  // multiple calendars only needs attendance fetched once. Prefer rows where
  // the calendar owner IS the true organizer (so we already have Graph
  // permission on the right user). If none, we'll retry with trueOrganizerMsId.
  const pending = await prisma.microsoftMeeting.findMany({
    where: {
      organizationId: orgId,
      attendanceSyncedAt: null,
      endTime: { gte: oldestAllowed, lte: newestAllowed },
      joinWebUrl: { not: null },
      trueOrganizerMsId: { not: null },
    },
    orderBy: { endTime: "desc" },
    take: BATCH_SIZE * 3, // pull extra so we can dedupe by iCalUId and still hit BATCH_SIZE unique
    select: {
      id: true,
      iCalUId: true,
      startTime: true,
      endTime: true,
      trueOrganizerMsId: true,
      organizerObjectId: true,
      joinWebUrl: true,
    },
  });

  // Dedupe by (iCalUId, startTime rounded to minute) so we don't fetch the
  // same occurrence multiple times.
  const seenInstance = new Set<string>();
  const unique = pending.filter((m) => {
    const key = `${m.iCalUId ?? m.id}|${m.startTime.toISOString().slice(0, 16)}`;
    if (seenInstance.has(key)) return false;
    seenInstance.add(key);
    return true;
  }).slice(0, BATCH_SIZE);

  let processed = 0;
  let withAttendance = 0;
  let failed = 0;
  let skipped = 0;

  for (const meeting of unique) {
    if (!meeting.trueOrganizerMsId || !meeting.joinWebUrl) {
      skipped += 1;
      continue;
    }
    try {
      // Resolve to onlineMeeting via the TRUE organizer's calendar (attendance
      // API rejects requests scoped to non-organizer users).
      const om = await findOnlineMeeting(client, meeting.trueOrganizerMsId, meeting.joinWebUrl);
      if (om.kind !== "ok") {
        skipped += 1;
        continue;
      }
      const reportsResult = await listAttendanceReports(client, meeting.trueOrganizerMsId, om.meeting.id);
      if (!Array.isArray(reportsResult)) {
        // policy_pending or not_found — record the attempt so we don't spin
        // on it forever. Empty array = "we tried, nothing there".
        await markAttendanceSynced(orgId, meeting.iCalUId, meeting.startTime, []);
        processed += 1;
        continue;
      }
      // Pick the report whose window matches our meeting occurrence. For a
      // one-off meeting there's typically one report. For recurring, we
      // match by proximity to our start time (within 30 min).
      const targetMs = meeting.startTime.getTime();
      const report = reportsResult
        .map((r) => ({ r, diff: Math.abs(new Date(r.meetingStartDateTime).getTime() - targetMs) }))
        .filter((x) => x.diff <= 30 * 60_000)
        .sort((a, b) => a.diff - b.diff)[0]?.r;
      if (!report) {
        // Meeting existed and attendance API responded, but no report matched
        // this occurrence — mark synced with empty so we don't retry.
        await markAttendanceSynced(orgId, meeting.iCalUId, meeting.startTime, []);
        processed += 1;
        continue;
      }
      const records = await listAttendanceRecords(client, meeting.trueOrganizerMsId, om.meeting.id, report.id);
      const flat = flattenRecords(records);
      await markAttendanceSynced(orgId, meeting.iCalUId, meeting.startTime, flat);
      processed += 1;
      if (flat.length > 0) withAttendance += 1;
    } catch (err) {
      failed += 1;
      logger.warn(
        { err, orgId, meetingId: meeting.id, iCalUId: meeting.iCalUId },
        "attendance_sync_failed",
      );
    }
  }

  logger.info(
    { orgId, processed, withAttendance, skipped, failed, queueSize: pending.length },
    "attendance_sync_batch",
  );
  return { processed, withAttendance, skipped, failed };
}

function flattenRecords(records: GraphAttendanceRecord[]): AttendanceRecordJson[] {
  return records.map((r) => {
    const joins = r.attendanceIntervals?.length ?? 0;
    const sortedIntervals = [...(r.attendanceIntervals ?? [])].sort((a, b) =>
      a.joinDateTime.localeCompare(b.joinDateTime),
    );
    return {
      upn: r.emailAddress ?? null,
      msObjectId: r.identity?.id ?? null,
      displayName: r.identity?.displayName ?? null,
      role: r.role,
      secondsAttended: r.totalAttendanceInSeconds ?? 0,
      joinCount: joins,
      firstJoinedAt: sortedIntervals[0]?.joinDateTime ?? null,
      lastLeftAt: sortedIntervals[sortedIntervals.length - 1]?.leaveDateTime ?? null,
    };
  });
}

// Write attendance to EVERY row for the same instance (iCalUId + startTime).
// We fetched it once, but multiple calendar owners have their own row for the
// same meeting — they should all see the same attendance data.
async function markAttendanceSynced(
  orgId: string,
  iCalUId: string | null,
  startTime: Date,
  records: AttendanceRecordJson[],
): Promise<void> {
  const startMin = new Date(startTime);
  startMin.setSeconds(0, 0);
  const startMinPlus = new Date(startMin.getTime() + 60_000);

  await prisma.microsoftMeeting.updateMany({
    where: {
      organizationId: orgId,
      ...(iCalUId ? { iCalUId } : {}),
      startTime: { gte: startMin, lt: startMinPlus },
    },
    data: {
      attendanceRecords: records as unknown as Prisma.InputJsonValue,
      attendanceSyncedAt: new Date(),
    },
  });
}
