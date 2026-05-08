import { create } from "zustand";
import type { TimeRange } from "@/lib/types";

export type { TimeRange } from "@/lib/types";
export type SortKey = "calls" | "talkTime" | "connectRate" | "missed";

interface UiState {
  range: TimeRange;
  sortBy: SortKey;
  selectedRepIds: Set<string>;
  activeGroupId: string | null;
  setRange: (r: TimeRange) => void;
  setSortBy: (s: SortKey) => void;
  toggleRep: (extId: string) => void;
  clearSelection: () => void;
  isSelected: (extId: string) => boolean;
  applyGroup: (groupId: string, memberExtIds: string[]) => void;
  setActiveGroupId: (id: string | null) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  range: "today",
  sortBy: "calls",
  selectedRepIds: new Set<string>(),
  activeGroupId: null,
  setRange: (range) => set({ range }),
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
