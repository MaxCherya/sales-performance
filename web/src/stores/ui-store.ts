import { create } from "zustand";
import type { TimeRange } from "@/lib/types";

export type { TimeRange } from "@/lib/types";
export type SortKey = "calls" | "talkTime" | "connectRate" | "missed";

interface UiState {
  range: TimeRange;
  // ISO timestamps used when range === "custom". Ignored otherwise.
  customStart: string | null;
  customEnd: string | null;
  sortBy: SortKey;
  selectedRepIds: Set<string>;
  activeGroupId: string | null;
  setRange: (r: TimeRange) => void;
  setCustomRange: (startIso: string, endIso: string) => void;
  setSortBy: (s: SortKey) => void;
  toggleRep: (extId: string) => void;
  clearSelection: () => void;
  isSelected: (extId: string) => boolean;
  applyGroup: (groupId: string, memberExtIds: string[]) => void;
  setActiveGroupId: (id: string | null) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  range: "today",
  customStart: null,
  customEnd: null,
  sortBy: "calls",
  selectedRepIds: new Set<string>(),
  activeGroupId: null,
  setRange: (range) => set({ range }),
  setCustomRange: (customStart, customEnd) =>
    set({ range: "custom", customStart, customEnd }),
  setSortBy: (sortBy) => set({ sortBy }),
  toggleRep: (extId) =>
    set((state) => {
      const next = new Set(state.selectedRepIds);
      if (next.has(extId)) next.delete(extId);
      else next.add(extId);
      return { selectedRepIds: next };
    }),
  clearSelection: () => set({ selectedRepIds: new Set(), activeGroupId: null }),
  isSelected: (extId) => get().selectedRepIds.has(extId),
  applyGroup: (groupId, memberExtIds) =>
    set({ selectedRepIds: new Set(memberExtIds), activeGroupId: groupId }),
  setActiveGroupId: (activeGroupId) => set({ activeGroupId }),
}));
