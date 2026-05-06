import { useQuery } from "@tanstack/react-query";
import { fetchHealth, fetchStats } from "@/lib/api";
import type { TimeRange } from "@/stores/ui-store";

export function useStats(range: TimeRange) {
  return useQuery({
    queryKey: ["stats", range],
    queryFn: () => fetchStats(range),
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
    staleTime: 4_000,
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
