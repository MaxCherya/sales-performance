import { aggregate, buildExtensionMap } from "./aggregator.js";
import { clearError, getStats, recordError, setStats } from "./cache.js";
import { rangeWindow } from "./dateRange.js";
import { env } from "./env.js";
import { fetchCallLog, fetchUserExtensions, getAccessToken } from "./ringcentral.js";
import type { RcExtension, TimeRange } from "./types.js";

interface ExtensionCache {
  records: RcExtension[];
  fetchedAt: number;
}

let extensionCache: ExtensionCache | null = null;
const EXT_TTL_MS = 60 * 60_000;

const inflight = new Map<TimeRange, Promise<void>>();

async function getExtensionMap(): Promise<Map<string, string>> {
  const now = Date.now();
  if (!extensionCache || now - extensionCache.fetchedAt > EXT_TTL_MS) {
    const records = await fetchUserExtensions();
    extensionCache = { records, fetchedAt: now };
  }
  return buildExtensionMap(extensionCache.records);
}

async function fetchAndCacheRange(range: TimeRange): Promise<void> {
  const win = rangeWindow(range);
  try {
    const extMap = await getExtensionMap();
    const records = await fetchCallLog({
      dateFrom: win.start,
      dateTo: win.end,
      maxPages: win.maxPages,
    });
    const stats = aggregate(range, records, extMap, win.start, win.end, win.includeHourly);
    setStats(range, stats);
    clearError();
    console.log(
      `[poll] ${range}: ${records.length} records, ${stats.totals.activeReps} reps, ${stats.totals.calls} calls`,
    );
  } catch (err) {
    recordError(err);
    console.error(`[poll] ${range} failed:`, err instanceof Error ? err.message : err);
    throw err;
  }
}

export async function refreshRange(range: TimeRange): Promise<void> {
  const existing = inflight.get(range);
  if (existing) return existing;
  const promise = fetchAndCacheRange(range).finally(() => {
    inflight.delete(range);
  });
  inflight.set(range, promise);
  return promise;
}

/**
 * Returns cache if fresh, otherwise refetches. Used by the API route to lazily
 * populate non-live ranges on demand.
 */
export async function ensureFresh(range: TimeRange): Promise<void> {
  const win = rangeWindow(range);
  const cached = getStats(range);
  if (cached && Date.now() - cached.updatedAt < win.freshMs) return;
  try {
    await refreshRange(range);
  } catch {
    // swallow — caller checks getStats() after
  }
}

export async function startPolling(): Promise<void> {
  try {
    await getAccessToken();
    console.log("[poll] initial JWT exchange OK");
  } catch (err) {
    recordError(err);
    console.error("[poll] initial token exchange failed:", err instanceof Error ? err.message : err);
  }

  refreshRange("today").catch(() => {});
  refreshRange("week").catch(() => {});

  setInterval(() => {
    refreshRange("today").catch(() => {});
  }, env.POLL_INTERVAL_MS);
  setInterval(() => {
    refreshRange("week").catch(() => {});
  }, env.WEEK_POLL_INTERVAL_MS);
}
