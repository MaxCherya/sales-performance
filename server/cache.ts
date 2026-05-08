import type { AggregatedStats, HealthInfo, RcCallRecord, TimeRange } from "./types.js";
import { ALL_RANGES } from "./types.js";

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
}

export function getRawCall(orgId: string, callId: string): RcCallRecord | null {
  return state.byOrg.get(orgId)?.rawCalls.get(callId) ?? null;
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
  for (const r of ALL_RANGES) {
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
