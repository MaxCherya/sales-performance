import { useQuery } from "@tanstack/react-query";
import {
  fetchMeetings,
  fetchMeetingSummary,
  fetchMeetingDetail,
  fetchMeetingTranscripts,
  type MeetingListItem,
  type MeetingListResponse,
  type MeetingSummaryResponse,
  type MeetingDetailResponse,
} from "@/lib/api";
import type { TimeRange } from "@/lib/types";

export function useMeetings(input: {
  range?: TimeRange;
  start?: string;
  end?: string;
  organizerObjectId?: string;
  organizerUpn?: string;
  limit?: number;
  enabled?: boolean;
}) {
  const { enabled = true, ...rest } = input;
  return useQuery<MeetingListResponse>({
    queryKey: ["meetings", rest],
    queryFn: () => fetchMeetings(rest),
    enabled,
    // Meeting data updates on a slow poll (fast sync every 5 min), so a
    // ~90-second stale window keeps the UI feeling live without hammering.
    staleTime: 90_000,
  });
}

export function useMeetingSummary(
  range: TimeRange,
  customStart?: string | null,
  customEnd?: string | null,
) {
  return useQuery<MeetingSummaryResponse>({
    queryKey: ["meeting-summary", range, customStart ?? null, customEnd ?? null],
    queryFn: () => fetchMeetingSummary(range, customStart, customEnd),
    staleTime: 90_000,
  });
}

export function useMeetingDetail(id: string | null) {
  return useQuery<MeetingDetailResponse>({
    queryKey: ["meeting", id],
    queryFn: () => fetchMeetingDetail(id!),
    enabled: !!id,
    retry: false,
  });
}

export function useMeetingTranscripts(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["meeting-transcripts", id],
    queryFn: () => fetchMeetingTranscripts(id!),
    enabled: !!id && enabled,
    retry: false,
  });
}

import { formatDateShort, localDayKey } from "@/lib/format";

// Group meetings by local calendar day for the /meetings page's day headers.
// Uses local-time bucketing (not UTC) so a meeting at 23:00 UK stays on
// "today", not the next day.
export function groupMeetingsByDay(
  meetings: MeetingListItem[],
): Array<{ day: string; label: string; items: MeetingListItem[] }> {
  const byDay = new Map<string, MeetingListItem[]>();
  for (const m of meetings) {
    const key = localDayKey(m.startTime);
    const arr = byDay.get(key) ?? [];
    arr.push(m);
    byDay.set(key, arr);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a > b ? -1 : 1))
    .map(([day, items]) => {
      // Sort items within a day by startTime, most recent first.
      const sorted = [...items].sort((a, b) =>
        a.startTime > b.startTime ? -1 : 1,
      );
      // Use the first meeting's actual ISO for the label so "Today"/"Yesterday"
      // resolve correctly (localDayKey strips time, formatDateShort needs a real
      // date to compare against `now`).
      return { day, label: formatDateShort(sorted[0]!.startTime), items: sorted };
    });
}
