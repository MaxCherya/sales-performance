import type { AggregatedStats, HealthInfo, TimeRange } from "./types.js";
import { ALL_RANGES } from "./types.js";

interface CacheEntry {
  data: AggregatedStats;
  updatedAt: number;
}

interface CacheState {
  ranges: Partial<Record<TimeRange, CacheEntry | null>>;
  errorCount: number;
  lastError: string | null;
  lastErrorAt: number | null;
  tokenValid: boolean;
}

const state: CacheState = {
  ranges: {},
  errorCount: 0,
  lastError: null,
  lastErrorAt: null,
  tokenValid: false,
};

export function setStats(range: TimeRange, data: AggregatedStats): void {
  state.ranges[range] = { data, updatedAt: Date.now() };
}

export function getStats(range: TimeRange): CacheEntry | null {
  return state.ranges[range] ?? null;
}

export function recordError(err: unknown): void {
  state.errorCount += 1;
  state.lastError = err instanceof Error ? err.message : String(err);
  state.lastErrorAt = Date.now();
}

export function clearError(): void {
  state.lastError = null;
}

export function setTokenValid(valid: boolean): void {
  state.tokenValid = valid;
}

export function getHealth(): HealthInfo {
  const now = Date.now();
  const cacheAgeMs: Partial<Record<TimeRange, number | null>> = {};
  for (const r of ALL_RANGES) {
    const entry = state.ranges[r];
    cacheAgeMs[r] = entry ? now - entry.updatedAt : null;
  }
  const anyCached = Object.values(state.ranges).some((e) => e !== null && e !== undefined);
  return {
    ok: state.tokenValid && anyCached,
    tokenValid: state.tokenValid,
    cacheAgeMs,
    errorCount: state.errorCount,
    lastError: state.lastError,
    lastErrorAt: state.lastErrorAt ? new Date(state.lastErrorAt).toISOString() : null,
  };
}
