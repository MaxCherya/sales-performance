import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { logger } from "./logger.js";
import type { AggregatedStats, HealthInfo, RcCallRecord, TimeRange } from "./types.js";
import { POLLABLE_RANGES } from "./types.js";

interface CacheEntry {
  data: AggregatedStats;
  updatedAt: number;
}

const MAX_RAW_CALLS_PER_ORG = 5000;

interface OrgCache {
  ranges: Partial<Record<TimeRange, CacheEntry | null>>;
  tokenValid: boolean;
  rawCalls: Map<string, RcCallRecord>;
}

interface CacheState {
  byOrg: Map<string, OrgCache>;
  errorCount: number;
  lastError: string | null;
  lastErrorAt: number | null;
}

const state: CacheState = {
  byOrg: new Map(),
  errorCount: 0,
  lastError: null,
  lastErrorAt: null,
};

function getOrInit(orgId: string): OrgCache {
  let cache = state.byOrg.get(orgId);
  if (!cache) {
    cache = { ranges: {}, tokenValid: false, rawCalls: new Map() };
    state.byOrg.set(orgId, cache);
  }
  return cache;
}

export function setStats(
  orgId: string,
  range: TimeRange,
  data: AggregatedStats,
  rawRecords?: RcCallRecord[],
): void {
  const cache = getOrInit(orgId);
  cache.ranges[range] = { data, updatedAt: Date.now() };
  if (rawRecords && rawRecords.length > 0) {
    for (const rec of rawRecords) {
      cache.rawCalls.set(rec.id, rec);
    }
    if (cache.rawCalls.size > MAX_RAW_CALLS_PER_ORG) {
      // Drop oldest by startTime to stay under the cap.
      const sorted = Array.from(cache.rawCalls.values()).sort((a, b) =>
        a.startTime.localeCompare(b.startTime),
      );
      const drop = sorted.slice(0, cache.rawCalls.size - MAX_RAW_CALLS_PER_ORG);
      for (const r of drop) cache.rawCalls.delete(r.id);
    }
  }
  // Persist asynchronously — never block the poll on a DB hiccup. If the
  // write fails the in-memory copy is still authoritative; the snapshot just
  // misses one update.
  void persistSnapshot(orgId, range, data);
}

async function persistSnapshot(
  orgId: string,
  range: TimeRange,
  data: AggregatedStats,
): Promise<void> {
  try {
    await prisma.statsSnapshot.upsert({
      where: { organizationId_range: { organizationId: orgId, range } },
      create: {
        organizationId: orgId,
        range,
        data: data as unknown as Prisma.InputJsonValue,
      },
      update: { data: data as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    logger.warn({ err, orgId, range }, "stats_snapshot_persist_failed");
  }
}

/**
 * Load every persisted snapshot into the in-memory cache. Called at boot so
 * the dashboard has data to show before the first successful poll completes
 * — critical when RC's auth API is rate-limiting us and the first JWT
 * exchange takes a minute to succeed.
 */
export async function warmCacheFromDb(): Promise<{ orgs: number; snapshots: number }> {
  try {
    const rows = await prisma.statsSnapshot.findMany({
      select: { organizationId: true, range: true, data: true, updatedAt: true },
    });
    const orgs = new Set<string>();
    for (const r of rows) {
      const range = r.range as TimeRange;
      if (range === "custom") continue;
      if (!POLLABLE_RANGES.includes(range)) continue;
      const cache = getOrInit(r.organizationId);
      cache.ranges[range] = {
        data: r.data as unknown as AggregatedStats,
        updatedAt: r.updatedAt.getTime(),
      };
      orgs.add(r.organizationId);
    }
    logger.info({ orgs: orgs.size, snapshots: rows.length }, "stats_cache_warmed");
    return { orgs: orgs.size, snapshots: rows.length };
  } catch (err) {
    logger.warn({ err }, "stats_cache_warm_failed");
    return { orgs: 0, snapshots: 0 };
  }
}

export function getRawCall(orgId: string, callId: string): RcCallRecord | null {
  return state.byOrg.get(orgId)?.rawCalls.get(callId) ?? null;
}

/** Iterate every raw call we've cached for this org. Used to build a
 *  contact's call timeline without spinning up another fetch against RC. */
export function getOrgRawCalls(orgId: string): RcCallRecord[] {
  const cache = state.byOrg.get(orgId);
  if (!cache) return [];
  return Array.from(cache.rawCalls.values());
}

/**
 * Pour raw records into the per-org call cache without writing a snapshot.
 * Used by the custom-range endpoint so clicking a call in a custom-range
 * feed can still open the detail modal — without polluting stats_snapshot
 * with ad-hoc query results.
 */
export function cacheRawCalls(orgId: string, records: RcCallRecord[]): void {
  if (records.length === 0) return;
  const cache = getOrInit(orgId);
  for (const rec of records) cache.rawCalls.set(rec.id, rec);
  if (cache.rawCalls.size > MAX_RAW_CALLS_PER_ORG) {
    const sorted = Array.from(cache.rawCalls.values()).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
    const drop = sorted.slice(0, cache.rawCalls.size - MAX_RAW_CALLS_PER_ORG);
    for (const r of drop) cache.rawCalls.delete(r.id);
  }
}

export function getStats(orgId: string, range: TimeRange): CacheEntry | null {
  const cache = state.byOrg.get(orgId);
  return cache?.ranges[range] ?? null;
}

export function recordError(err: unknown): void {
  state.errorCount += 1;
  state.lastError = err instanceof Error ? err.message : String(err);
  state.lastErrorAt = Date.now();
}

export function clearError(): void {
  state.lastError = null;
}

export function setTokenValid(orgId: string, valid: boolean): void {
  getOrInit(orgId).tokenValid = valid;
}

export function getHealth(orgId: string | null): HealthInfo {
  const now = Date.now();
  const cacheAgeMs: Partial<Record<TimeRange, number | null>> = {};
  const cache = orgId ? state.byOrg.get(orgId) : null;
  for (const r of POLLABLE_RANGES) {
    const entry = cache?.ranges[r];
    cacheAgeMs[r] = entry ? now - entry.updatedAt : null;
  }
  const tokenValid = cache?.tokenValid ?? false;
  const anyCached = !!cache && Object.values(cache.ranges).some((e) => !!e);
  return {
    ok: tokenValid && anyCached,
    tokenValid,
    cacheAgeMs,
    errorCount: state.errorCount,
    lastError: state.lastError,
    lastErrorAt: state.lastErrorAt ? new Date(state.lastErrorAt).toISOString() : null,
  };
}
