import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchHealth, fetchStats } from "@/lib/api";
import { LIVE_RANGES, type TimeRange } from "@/lib/types";

export function useStats(range: TimeRange) {
  const isLive = LIVE_RANGES.has(range);
  return useQuery({
    queryKey: ["stats", range],
    queryFn: () => fetchStats(range),
    refetchInterval: isLive ? 5_000 : 5 * 60_000,
    refetchIntervalInBackground: isLive,
    staleTime: isLive ? 4_000 : 4 * 60_000,
    // Keep showing the last successful payload through transient errors and
    // range-switch refetches. Without this, a single 503 / 5xx wipes the
    // dashboard to a blank state while the next poll runs.
    placeholderData: keepPreviousData,
  });
}

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 10_000,
    staleTime: 5_000,
  });
}
