import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchHealth, fetchStats } from "@/lib/api";
import { LIVE_RANGES, type TimeRange } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";

export function useStats(range: TimeRange) {
  const customStart = useUiStore((s) => s.customStart);
  const customEnd = useUiStore((s) => s.customEnd);
  const isLive = LIVE_RANGES.has(range);
  const isCustom = range === "custom";

  return useQuery({
    queryKey: isCustom ? ["stats", "custom", customStart, customEnd] : ["stats", range],
    queryFn: () => fetchStats(range, customStart, customEnd),
    // Custom ranges are snapshots — no background refetch. Live ranges poll fast.
    refetchInterval: isCustom ? false : isLive ? 5_000 : 5 * 60_000,
    refetchIntervalInBackground: !isCustom && isLive,
    staleTime: isCustom ? 60_000 : isLive ? 4_000 : 4 * 60_000,
    enabled: !isCustom || (!!customStart && !!customEnd),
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
