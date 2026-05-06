import type { AggregatedStats, HealthInfo } from "./types.js";

interface CacheState {
  today: { data: AggregatedStats; updatedAt: number } | null;
  week: { data: AggregatedStats; updatedAt: number } | null;
  errorCount: number;
  lastError: string | null;
  lastErrorAt: number | null;
  tokenValid: boolean;
}

const state: CacheState = {
  today: null,
  week: null,
  errorCount: 0,
  lastError: null,
  lastErrorAt: null,
  tokenValid: false,
};

export function setStats(range: "today" | "week", data: AggregatedStats): void {
  state[range] = { data, updatedAt: Date.now() };
}

export function getStats(range: "today" | "week"): { data: AggregatedStats; updatedAt: number } | null {
  return state[range];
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
  return {
    ok: state.tokenValid && (state.today !== null || state.week !== null),
    tokenValid: state.tokenValid,
    cacheAgeMs: {
      today: state.today ? now - state.today.updatedAt : null,
      week: state.week ? now - state.week.updatedAt : null,
    },
    errorCount: state.errorCount,
    lastError: state.lastError,
    lastErrorAt: state.lastErrorAt ? new Date(state.lastErrorAt).toISOString() : null,
  };
}
