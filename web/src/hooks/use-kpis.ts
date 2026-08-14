import { useQuery } from "@tanstack/react-query";
import {
  fetchGroupKpis,
  fetchLiveMeetings,
  type GroupKpiResponse,
} from "@/lib/api";
import type { TimeRange } from "@/lib/types";

export function useGroupKpis(
  groupId: string | null,
  range: TimeRange,
  customStart?: string | null,
  customEnd?: string | null,
) {
  const isCustom = range === "custom";
  const enabled =
    !!groupId && (!isCustom || (!!customStart && !!customEnd));
  return useQuery<GroupKpiResponse>({
    queryKey: ["kpis", groupId, range, customStart ?? null, customEnd ?? null],
    queryFn: () =>
      fetchGroupKpis(groupId!, range, customStart ?? undefined, customEnd ?? undefined),
    enabled,
    // Auto-refresh: today needs to feel live (every 45s), everything else
    // tolerates a longer cache since it's mostly-historical data.
    refetchInterval: range === "today" ? 45_000 : 5 * 60_000,
    staleTime: range === "today" ? 30_000 : 2 * 60_000,
  });
}

export function useKpiSeries(
  groupId: string | null,
  metric: "calls" | "meetings",
  days = 7,
) {
  return useQuery({
    queryKey: ["kpi-series", groupId, metric, days],
    queryFn: async () => {
      const { fetchKpiSeries } = await import("@/lib/api");
      return fetchKpiSeries(groupId!, metric, days);
    },
    enabled: !!groupId,
    staleTime: 5 * 60_000,
  });
}

export function useLiveMeetings(groupId: string | null) {
  return useQuery({
    queryKey: ["live-meetings", groupId],
    queryFn: () => fetchLiveMeetings(groupId!),
    enabled: !!groupId,
    // 30s poll — this is the "someone is in a meeting right now" widget, we
    // want it to feel real-time but not hammer the DB.
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}
