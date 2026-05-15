import { aggregate, buildExtensionMap } from "./aggregator.js";
import {
  cacheRawCalls,
  clearError,
  getStats,
  recordError,
  setStats,
  setTokenValid,
} from "./cache.js";
import { rangeWindow } from "./dateRange.js";
import { prisma } from "./db.js";
import { decryptJson } from "./crypto.js";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { RcClient, type RingCentralCredentials } from "./ringcentral.js";
import type { AggregatedStats, RcExtension, TimeRange } from "./types.js";
import { enrichWithMicrosoft } from "./integrations/microsoft/enrich.js";

interface ExtensionCache {
  records: RcExtension[];
  fetchedAt: number;
}

const extensionCache = new Map<string, ExtensionCache>();
const EXT_TTL_MS = 60 * 60_000;

const inflight = new Map<string, Promise<void>>();
const orgClients = new Map<string, RcClient>();

interface OrgScheduler {
  intervals: NodeJS.Timeout[];
}

const schedulers = new Map<string, OrgScheduler>();

export function invalidateRcClient(orgId: string): void {
  orgClients.delete(orgId);
  extensionCache.delete(orgId);
}

async function loadClient(orgId: string): Promise<RcClient | null> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "RINGCENTRAL" },
    },
  });
  if (!integration || integration.status !== "CONNECTED") {
    setTokenValid(orgId, false);
    return null;
  }
  const creds = decryptJson<RingCentralCredentials>(
    Buffer.from(integration.encryptedCredentials),
  );
  const client = new RcClient(creds);
  client.onTokenValidChange = (valid) => setTokenValid(orgId, valid);
  return client;
}

async function getClient(orgId: string): Promise<RcClient | null> {
  const cached = orgClients.get(orgId);
  if (cached) return cached;
  const fresh = await loadClient(orgId);
  if (fresh) orgClients.set(orgId, fresh);
  return fresh;
}

/** Public accessor for the per-org RC client (used by the recording proxy). */
export function getOrgRcClient(orgId: string): Promise<RcClient | null> {
  return getClient(orgId);
}

async function getExtensionMap(
  orgId: string,
  client: RcClient,
): Promise<Map<string, string>> {
  const now = Date.now();
  const cached = extensionCache.get(orgId);
  if (!cached || now - cached.fetchedAt > EXT_TTL_MS) {
    const records = await client.fetchUserExtensions();
    extensionCache.set(orgId, { records, fetchedAt: now });
    return buildExtensionMap(records);
  }
  return buildExtensionMap(cached.records);
}

async function fetchAndCacheRange(orgId: string, range: TimeRange): Promise<void> {
  const client = await getClient(orgId);
  if (!client) {
    logger.debug({ orgId, range }, "poll_skipped_no_integration");
    return;
  }
  const win = rangeWindow(range);
  try {
    const extMap = await getExtensionMap(orgId, client);
    const records = await client.fetchCallLog({
      dateFrom: win.start,
      dateTo: win.end,
      maxPages: win.maxPages,
    });
    const stats = aggregate(range, records, extMap, win.start, win.end, win.includeHourly);
    // Enrich with Microsoft/Dynamics data at poll time, not request time —
    // otherwise every /api/stats hit (every 5s per dashboard tab) runs ~12
    // prisma queries via enrichWithMicrosoft. With N tabs open this is the
    // dominant DB cost. Now enrichment happens at the RC poll cadence (~60s
    // for "today", less often for longer ranges), and the dashboard just
    // reads the precomputed blob. MS data freshness is bounded by the RC
    // tick interval — acceptable for a sales dashboard.
    const enriched = await enrichWithMicrosoft(orgId, stats);
    setStats(orgId, range, enriched, records);
    clearError();
    await prisma.integration
      .update({
        where: {
          organizationId_provider: { organizationId: orgId, provider: "RINGCENTRAL" },
        },
        data: { lastSyncedAt: new Date(), lastError: null },
      })
      .catch(() => {});
    logger.info(
      {
        orgId,
        range,
        records: records.length,
        activeReps: stats.totals.activeReps,
        calls: stats.totals.calls,
      },
      "poll_completed",
    );
  } catch (err) {
    recordError(err);
    const msg = err instanceof Error ? err.message : String(err);
    // Record the error message but keep the integration CONNECTED. Transient
    // RC errors (429, 5xx, network) are routine; we don't want a single bad
    // poll to disconnect the customer. Status-flips happen only when the
    // user explicitly disconnects or when JWT exchange itself fails.
    await prisma.integration
      .update({
        where: {
          organizationId_provider: { organizationId: orgId, provider: "RINGCENTRAL" },
        },
        data: { lastError: msg.slice(0, 500) },
      })
      .catch(() => {});
    logger.error({ err, orgId, range }, "poll_failed");
    throw err;
  }
}

/**
 * Compute stats for an arbitrary [start, end] window. No caching, no
 * background polling — called from `GET /api/stats?range=custom`. Latency
 * scales with the window size and RC's call-log pagination, so the client
 * should show a loading state. Returns null if the org has no RC integration
 * configured (route surfaces this as 503).
 */
export async function computeCustomRange(
  orgId: string,
  start: Date,
  end: Date,
): Promise<AggregatedStats | null> {
  const client = await getClient(orgId);
  if (!client) return null;

  const extMap = await getExtensionMap(orgId, client);
  // Allow up to 60 pages (~15 000 calls) before truncating — generous enough
  // for any reasonable "last quarter" sweep without letting a year-wide
  // request DoS RC's rate budget.
  const records = await client.fetchCallLog({
    dateFrom: start,
    dateTo: end,
    maxPages: 60,
  });
  // Park raw records in the in-memory cache so the call-detail modal can
  // still open for calls fetched via a custom range (otherwise GET
  // /api/calls/:id 404s for these).
  cacheRawCalls(orgId, records);
  // For windows ≤ 24 hours we render the per-hour chart; longer ranges drop
  // it (the chart aggregates across days into the same 24-hour axis and
  // becomes confusing).
  const includeHourly = end.getTime() - start.getTime() <= 25 * 60 * 60_000;
  const stats = aggregate("custom" as TimeRange, records, extMap, start, end, includeHourly);
  // Custom range is uncached, so we enrich inline here (one-shot, not on a
  // dashboard refetch loop).
  return enrichWithMicrosoft(orgId, stats);
}

export async function refreshRange(orgId: string, range: TimeRange): Promise<void> {
  const key = `${orgId}::${range}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise = fetchAndCacheRange(orgId, range).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

/**
 * Returns cache if fresh, otherwise refetches. Used by the API route to lazily
 * populate non-live ranges (and warm up orgs whose schedulers haven't run yet).
 */
export async function ensureFresh(orgId: string, range: TimeRange): Promise<void> {
  const win = rangeWindow(range);
  const cached = getStats(orgId, range);
  if (cached && Date.now() - cached.updatedAt < win.freshMs) return;
  try {
    await refreshRange(orgId, range);
  } catch {
    // swallow — caller checks getStats() after
  }
}

export async function startScheduler(orgId: string): Promise<void> {
  stopScheduler(orgId);
  invalidateRcClient(orgId);

  const client = await getClient(orgId);
  if (!client) {
    logger.warn({ orgId }, "scheduler_skipped_no_integration");
    return;
  }

  try {
    await client.getAccessToken();
    logger.info({ orgId }, "rc_jwt_exchange_ok");
  } catch (err) {
    logger.error({ err, orgId }, "rc_jwt_exchange_failed");
    return;
  }

  refreshRange(orgId, "today").catch(() => {});
  refreshRange(orgId, "week").catch(() => {});

  const intervals: NodeJS.Timeout[] = [
    setInterval(() => {
      refreshRange(orgId, "today").catch(() => {});
    }, env.POLL_INTERVAL_MS),
    setInterval(() => {
      refreshRange(orgId, "week").catch(() => {});
    }, env.WEEK_POLL_INTERVAL_MS),
  ];

  schedulers.set(orgId, { intervals });
  logger.info({ orgId }, "scheduler_started");
}

export function stopScheduler(orgId: string): void {
  const sched = schedulers.get(orgId);
  if (!sched) return;
  for (const i of sched.intervals) clearInterval(i);
  schedulers.delete(orgId);
  invalidateRcClient(orgId);
  logger.info({ orgId }, "scheduler_stopped");
}

export async function startAllSchedulers(): Promise<void> {
  const integrations = await prisma.integration.findMany({
    where: { provider: "RINGCENTRAL", status: "CONNECTED" },
    select: { organizationId: true },
  });
  logger.info({ count: integrations.length }, "scheduler_bulk_start");
  await Promise.all(
    integrations.map(({ organizationId }) => startScheduler(organizationId)),
  );
}

export function stopAllSchedulers(): void {
  for (const orgId of Array.from(schedulers.keys())) {
    stopScheduler(orgId);
  }
}
