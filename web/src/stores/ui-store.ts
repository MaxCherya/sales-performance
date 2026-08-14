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

// The dashboard is group-scoped — no data shows until a group is selected.
// We persist the selection in localStorage so a hard refresh doesn't reset
// the admin's context (they'd have to re-pick every time otherwise).
const ACTIVE_GROUP_KEY = "sp.activeGroupId";
const RANGE_KEY = "sp.range";
const initialActiveGroupId = (() => {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_GROUP_KEY);
})();
const initialRange = (() => {
  if (typeof window === "undefined") return "today" as TimeRange;
  const raw = window.localStorage.getItem(RANGE_KEY);
  return (raw as TimeRange) ?? ("today" as TimeRange);
})();

export const useUiStore = create<UiState>((set, get) => ({
  range: initialRange,
  customStart: null,
  customEnd: null,
  sortBy: "calls",
  selectedRepIds: new Set<string>(),
  activeGroupId: initialActiveGroupId,
  setRange: (range) => {
    if (typeof window !== "undefined") window.localStorage.setItem(RANGE_KEY, range);
    set({ range });
  },
  setCustomRange: (customStart, customEnd) => {
    if (typeof window !== "undefined") window.localStorage.setItem(RANGE_KEY, "custom");
    set({ range: "custom", customStart, customEnd });
  },
  setSortBy: (sortBy) => set({ sortBy }),
  toggleRep: (extId) =>
    set((state) => {
      const next = new Set(state.selectedRepIds);
      if (next.has(extId)) next.delete(extId);
      else next.add(extId);
      return { selectedRepIds: next };
    }),
  clearSelection: () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ACTIVE_GROUP_KEY);
    }
    set({ selectedRepIds: new Set(), activeGroupId: null });
  },
  isSelected: (extId) => get().selectedRepIds.has(extId),
  applyGroup: (groupId, memberExtIds) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_GROUP_KEY, groupId);
    }
    set({ selectedRepIds: new Set(memberExtIds), activeGroupId: groupId });
  },
  setActiveGroupId: (activeGroupId) => {
    if (typeof window !== "undefined") {
      if (activeGroupId) window.localStorage.setItem(ACTIVE_GROUP_KEY, activeGroupId);
      else window.localStorage.removeItem(ACTIVE_GROUP_KEY);
    }
    set({ activeGroupId });
  },
}));
