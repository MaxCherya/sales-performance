import { prisma } from "../../db.js";
import { decryptJson } from "../../crypto.js";
import { logger } from "../../logger.js";
import { MicrosoftClient, type MicrosoftCredentials } from "./auth.js";
import {
  syncMicrosoftUsers,
  syncMeetings,
  syncEmailCounts,
  syncDynamicsSystemUsers,
  syncDynamicsActivities,
  syncDynamicsOpportunities,
  syncDynamicsContactsAccountsAndRebuildIndex,
  syncDynamicsLeads,
  recordSyncTimestamp,
  getLastSyncTimestamp,
} from "./sync.js";
import { autoMatchReps } from "./repMapping.js";
import { syncMeetingAttendance } from "./attendance.js";
import { cleanupStaleMeetings } from "./cleanup.js";

const FAST_INTERVAL_MS = 5 * 60_000;
const SLOW_INTERVAL_MS = 30 * 60_000;
const EMAIL_INTERVAL_MS = 60 * 60_000;
// Attendance reports become available ~5 min after a meeting ends. Poll every
// 10 min so we typically capture attendance within 15 min of a meeting
// finishing. Batch cap in the sync itself keeps each tick lightweight.
const ATTENDANCE_INTERVAL_MS = 10 * 60_000;

interface OrgScheduler {
  intervals: NodeJS.Timeout[];
}

const schedulers = new Map<string, OrgScheduler>();
const orgClients = new Map<string, MicrosoftClient>();

// Scheduler-level inflight guards. If a fast tick is still running when the
// next interval fires, we skip rather than overlap — the inner withLock guards
// per-sync re-entrancy, but without this scheduler-level dedupe the sibling
// Promise.allSettled syncs would all re-run in parallel with the previous tick,
// hammering the Graph/Dynamics APIs with duplicate work. Mirror the pattern
// from server/poller.ts's `inflight` map.
const inflightFast = new Map<string, Promise<void>>();
const inflightSlow = new Map<string, Promise<void>>();
const inflightEmail = new Map<string, Promise<void>>();
const inflightAttendance = new Map<string, Promise<void>>();

export function invalidateMicrosoftClient(orgId: string): void {
  orgClients.delete(orgId);
}

async function loadClient(orgId: string): Promise<MicrosoftClient | null> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
    },
  });
  if (!integration || integration.status !== "CONNECTED") return null;
  const creds = decryptJson<MicrosoftCredentials>(
    Buffer.from(integration.encryptedCredentials),
  );
  return new MicrosoftClient(creds);
}

export async function getOrgMicrosoftClient(
  orgId: string,
): Promise<MicrosoftClient | null> {
  const cached = orgClients.get(orgId);
  if (cached) return cached;
  const fresh = await loadClient(orgId);
  if (fresh) orgClients.set(orgId, fresh);
  return fresh;
}

async function runFastSyncImpl(orgId: string): Promise<void> {
  const client = await getOrgMicrosoftClient(orgId);
  if (!client) return;
  try {
    const since =
      (await getLastSyncTimestamp(orgId, "fast")) ??
      new Date(Date.now() - 24 * 60 * 60_000);
    await Promise.allSettled([
      syncDynamicsActivities(orgId, client, since),
      syncDynamicsOpportunities(orgId, client, since),
      syncMeetings(orgId, client, { lookbackHours: 168, lookaheadHours: 24 }),
    ]);
    await recordSyncTimestamp(orgId, "fast");
  } catch (err) {
    await recordError(orgId, err);
  }
}

async function runSlowSyncImpl(orgId: string): Promise<void> {
  const client = await getOrgMicrosoftClient(orgId);
  if (!client) return;
  // Run each sync independently so a permission failure on Graph doesn't
  // block Dynamics, or vice versa. allSettled means we get visibility into
  // every failure without aborting the others.
  const results = await Promise.allSettled([
    syncMicrosoftUsers(orgId, client),
    syncDynamicsSystemUsers(orgId, client),
    syncDynamicsContactsAccountsAndRebuildIndex(orgId, client),
    syncDynamicsLeads(orgId, client),
    // Prune meetings that vanished from calendars since we last saw them.
    // Runs on the slow tick — 30-min interval is fine for cleanup.
    cleanupStaleMeetings(orgId),
  ]);
  for (const r of results) {
    if (r.status === "rejected") {
      await recordError(orgId, r.reason);
    }
  }
  // autoMatchReps relies on all three having run; safe to call regardless —
  // it just no-ops on whichever rows didn't populate.
  try {
    await autoMatchReps(orgId);
  } catch (err) {
    await recordError(orgId, err);
  }
  await recordSyncTimestamp(orgId, "slow");
}

async function runEmailSyncImpl(orgId: string): Promise<void> {
  const client = await getOrgMicrosoftClient(orgId);
  if (!client) return;
  try {
    await syncEmailCounts(orgId, client);
    await recordSyncTimestamp(orgId, "email");
  } catch (err) {
    await recordError(orgId, err);
  }
}

async function runAttendanceSyncImpl(orgId: string): Promise<void> {
  const client = await getOrgMicrosoftClient(orgId);
  if (!client) return;
  try {
    await syncMeetingAttendance(orgId, client);
    await recordSyncTimestamp(orgId, "attendance");
  } catch (err) {
    await recordError(orgId, err);
  }
}

// Dedupe wrappers: if a previous tick is still running, return that Promise
// rather than starting another. Without this, a slow tick that exceeds its
// interval (e.g. a 35-min slow sync against a 30-min interval) would have the
// next interval start a sibling — they would race against each other, doubling
// the load on Graph/Dynamics and producing the inconsistent log lines.
function dedupe(
  map: Map<string, Promise<void>>,
  orgId: string,
  fn: () => Promise<void>,
): Promise<void> {
  const existing = map.get(orgId);
  if (existing) return existing;
  const p = fn().finally(() => map.delete(orgId));
  map.set(orgId, p);
  return p;
}

async function runFastSync(orgId: string): Promise<void> {
  return dedupe(inflightFast, orgId, () => runFastSyncImpl(orgId));
}

async function runSlowSync(orgId: string): Promise<void> {
  return dedupe(inflightSlow, orgId, () => runSlowSyncImpl(orgId));
}

async function runEmailSync(orgId: string): Promise<void> {
  return dedupe(inflightEmail, orgId, () => runEmailSyncImpl(orgId));
}

async function runAttendanceSync(orgId: string): Promise<void> {
  return dedupe(inflightAttendance, orgId, () => runAttendanceSyncImpl(orgId));
}

async function recordError(orgId: string, err: unknown): Promise<void> {
  const msg = err instanceof Error ? err.message : String(err);
  logger.error({ err, orgId }, "ms_sync_failed");
  await prisma.integration
    .update({
      where: {
        organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
      },
      data: { lastError: msg.slice(0, 500) },
    })
    .catch(() => {});
}

export async function startMicrosoftScheduler(orgId: string): Promise<void> {
  stopMicrosoftScheduler(orgId);
  invalidateMicrosoftClient(orgId);

  const client = await getOrgMicrosoftClient(orgId);
  if (!client) {
    logger.warn({ orgId }, "ms_scheduler_skipped_no_integration");
    return;
  }

  // Probe both tokens up front; surfaces credential issues immediately rather
  // than letting the first sync fail.
  try {
    await Promise.all([
      client.getAccessToken("graph"),
      client.getAccessToken("dynamics"),
    ]);
    logger.info({ orgId }, "ms_token_exchange_ok");
  } catch (err) {
    logger.error({ err, orgId }, "ms_token_exchange_failed");
    await recordError(orgId, err);
    return;
  }

  // Kick off initial sync. Slow runs first so users/contacts exist before
  // activities/opportunities try to enrich with owner emails.
  runSlowSync(orgId)
    .then(() => Promise.all([runFastSync(orgId), runEmailSync(orgId)]))
    .catch(() => {});

  const intervals: NodeJS.Timeout[] = [
    setInterval(() => {
      runFastSync(orgId).catch(() => {});
    }, FAST_INTERVAL_MS),
    setInterval(() => {
      runSlowSync(orgId).catch(() => {});
    }, SLOW_INTERVAL_MS),
    setInterval(() => {
      runEmailSync(orgId).catch(() => {});
    }, EMAIL_INTERVAL_MS),
    setInterval(() => {
      runAttendanceSync(orgId).catch(() => {});
    }, ATTENDANCE_INTERVAL_MS),
  ];
  // Fire attendance sync shortly after boot too — otherwise we wait a full
  // interval before the first fetch. Meeting sync above needs to run first
  // (attendance needs trueOrganizerMsId which meeting sync populates).
  setTimeout(() => {
    runAttendanceSync(orgId).catch(() => {});
  }, 30_000);

  schedulers.set(orgId, { intervals });
  logger.info({ orgId }, "ms_scheduler_started");
}

export function stopMicrosoftScheduler(orgId: string): void {
  const sched = schedulers.get(orgId);
  if (!sched) return;
  for (const i of sched.intervals) clearInterval(i);
  schedulers.delete(orgId);
  invalidateMicrosoftClient(orgId);
  logger.info({ orgId }, "ms_scheduler_stopped");
}

export async function startAllMicrosoftSchedulers(): Promise<void> {
  const integrations = await prisma.integration.findMany({
    where: { provider: "MICROSOFT", status: "CONNECTED" },
    select: { organizationId: true },
  });
  logger.info({ count: integrations.length }, "ms_scheduler_bulk_start");
  await Promise.all(integrations.map(({ organizationId }) => startMicrosoftScheduler(organizationId)));
}

export function stopAllMicrosoftSchedulers(): void {
  for (const orgId of Array.from(schedulers.keys())) {
    stopMicrosoftScheduler(orgId);
  }
}

/** Run all syncs once, regardless of interval — used by the manual "sync now" button. */
export async function runAllSyncsOnce(orgId: string): Promise<void> {
  await runSlowSync(orgId);
  await Promise.all([runFastSync(orgId), runEmailSync(orgId)]);
  // Attendance last — depends on meeting sync having populated trueOrganizerMsId.
  await runAttendanceSync(orgId);
}
