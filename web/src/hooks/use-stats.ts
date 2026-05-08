import { useQuery } from "@tanstack/react-query";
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
