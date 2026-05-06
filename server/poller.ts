import { aggregate, buildExtensionMap } from "./aggregator.js";
import { clearError, recordError, setStats } from "./cache.js";
import { env } from "./env.js";
import { fetchCallLog, fetchUserExtensions, getAccessToken } from "./ringcentral.js";
import type { RcExtension } from "./types.js";

interface ExtensionCache {
  records: RcExtension[];
  fetchedAt: number;
}

let extensionCache: ExtensionCache | null = null;
const EXT_TTL_MS = 60 * 60_000;

let todayLock = false;
let weekLock = false;

async function getExtensionMap(): Promise<Map<string, string>> {
  const now = Date.now();
  if (!extensionCache || now - extensionCache.fetchedAt > EXT_TTL_MS) {
    const records = await fetchUserExtensions();
    extensionCache = { records, fetchedAt: now };
  }
  return buildExtensionMap(extensionCache.records);
}

function startOfTodayLocal(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfWeekLocal(): Date {
  const d = startOfTodayLocal();
  d.setDate(d.getDate() - 6);
  return d;
}

async function pollToday(): Promise<void> {
  if (todayLock) return;
  todayLock = true;
  try {
    const extMap = await getExtensionMap();
    const start = startOfTodayLocal();
    const end = new Date();
    const records = await fetchCallLog({ dateFrom: start, dateTo: end, maxPages: 6 });
    const stats = aggregate("today", records, extMap, start, end);
    setStats("today", stats);
    clearError();
    console.log(
      `[poll] today: ${records.length} records, ${stats.totals.activeReps} reps, ${stats.totals.calls} calls`,
    );
  } catch (err) {
    recordError(err);
    console.error("[poll] today failed:", err instanceof Error ? err.message : err);
  } finally {
    todayLock = false;
  }
}

async function pollWeek(): Promise<void> {
  if (weekLock) return;
  weekLock = true;
  try {
    const extMap = await getExtensionMap();
    const start = startOfWeekLocal();
    const end = new Date();
    const records = await fetchCallLog({ dateFrom: start, dateTo: end, maxPages: 20 });
    const stats = aggregate("week", records, extMap, start, end);
    setStats("week", stats);
    console.log(
      `[poll] week:  ${records.length} records, ${stats.totals.activeReps} reps, ${stats.totals.calls} calls`,
    );
  } catch (err) {
    recordError(err);
    console.error("[poll] week failed:", err instanceof Error ? err.message : err);
  } finally {
    weekLock = false;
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

  await pollToday();
  pollWeek();

  setInterval(pollToday, env.POLL_INTERVAL_MS);
  setInterval(pollWeek, env.WEEK_POLL_INTERVAL_MS);
}
