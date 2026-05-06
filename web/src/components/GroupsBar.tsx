import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, FolderPlus, MoreHorizontal, Pencil, Save, Trash2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import {
  nextGroupId,
  useGroups,
  useSaveGroups,
  withRemovedGroup,
  withUpsertedGroup,
} from "@/hooks/use-groups";
import type { Group, GroupColor, GroupDoc } from "@/lib/types";
import type { RepStats } from "@/lib/types";

const COLOR_CLASSES: Record<GroupColor, { active: string; idle: string; dot: string }> = {
  emerald: {
    active: "bg-emerald-500/20 text-emerald-200 ring-emerald-400/40",
    idle: "text-emerald-300/80 ring-emerald-400/20 hover:bg-emerald-500/10",
    dot: "bg-emerald-400",
  },
  violet: {
    active: "bg-violet-500/20 text-violet-200 ring-violet-400/40",
    idle: "text-violet-300/80 ring-violet-400/20 hover:bg-violet-500/10",
    dot: "bg-violet-400",
  },
  amber: {
    active: "bg-amber-500/20 text-amber-200 ring-amber-400/40",
    idle: "text-amber-300/80 ring-amber-400/20 hover:bg-amber-500/10",
    dot: "bg-amber-400",
  },
  sky: {
    active: "bg-sky-500/20 text-sky-200 ring-sky-400/40",
    idle: "text-sky-300/80 ring-sky-400/20 hover:bg-sky-500/10",
    dot: "bg-sky-400",
  },
  rose: {
    active: "bg-rose-500/20 text-rose-200 ring-rose-400/40",
    idle: "text-rose-300/80 ring-rose-400/20 hover:bg-rose-500/10",
    dot: "bg-rose-400",
  },
  teal: {
    active: "bg-teal-500/20 text-teal-200 ring-teal-400/40",
    idle: "text-teal-300/80 ring-teal-400/20 hover:bg-teal-500/10",
    dot: "bg-teal-400",
  },
};

const COLOR_CYCLE: GroupColor[] = ["emerald", "violet", "amber", "sky", "rose", "teal"];

function setsEqual(a: Set<string>, b: string[]): boolean {
  if (a.size !== b.length) return false;
  for (const id of b) if (!a.has(id)) return false;
  return true;
}

interface ChipProps {
  group: Group;
  active: boolean;
  matchesSelection: boolean;
  totalReps: number;
  onClick: () => void;
  onMenu: (action: "rename" | "recolor" | "delete") => void;
}

function GroupChip({ group, active, matchesSelection, onClick, onMenu }: ChipProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const palette = COLOR_CLASSES[group.color];
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors",
          active ? palette.active : palette.idle,
          active && !matchesSelection && "ring-dashed",
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", palette.dot)} />
        <span>{group.name}</span>
        <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] tabular-nums">
          {group.memberExtIds.length}
        </span>
        {active && !matchesSelection && (
          <span className="text-[10px] uppercase tracking-wider opacity-70">edited</span>
        )}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((v) => !v);
        }}
        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-card text-muted-foreground opacity-0 ring-1 ring-white/10 transition-opacity hover:text-foreground group-hover:opacity-100"
        style={{ opacity: menuOpen ? 1 : undefined }}
        aria-label="Group actions"
      >
        <MoreHorizontal className="h-3 w-3" />
      </button>
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute left-0 top-full z-10 mt-1 flex w-40 flex-col rounded-lg border border-white/10 bg-card/95 p-1 text-xs shadow-xl backdrop-blur"
            onMouseLeave={() => setMenuOpen(false)}
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onMenu("rename");
              }}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground transition-colors hover:bg-white/5"
            >
              <Pencil className="h-3 w-3" /> Rename
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onMenu("recolor");
              }}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground transition-colors hover:bg-white/5"
            >
              <span className={cn("h-3 w-3 rounded-full", palette.dot)} /> Cycle color
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onMenu("delete");
              }}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-rose-300 transition-colors hover:bg-rose-500/10"
            >
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function GroupsBar({ allReps }: { allReps: RepStats[] }) {
  const { data: groupsDoc } = useGroups();
  const { mutate: persist } = useSaveGroups();

  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const activeGroupId = useUiStore((s) => s.activeGroupId);
  const applyGroup = useUiStore((s) => s.applyGroup);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setActiveGroupId = useUiStore((s) => s.setActiveGroupId);

  const activeGroup = useMemo(
    () => groupsDoc?.groups.find((g) => g.id === activeGroupId) ?? null,
    [groupsDoc, activeGroupId],
  );
  const matchesActive = activeGroup
    ? setsEqual(selectedRepIds, activeGroup.memberExtIds)
    : false;
  const hasCustomSelection =
    selectedRepIds.size > 0 && (!activeGroup || !matchesActive);

  const upsert = (next: Group, doc: GroupDoc) => {
    persist(withUpsertedGroup(doc, next));
  };

  const handleApply = (g: Group) => {
    if (activeGroupId === g.id && matchesActive) {
      clearSelection();
    } else {
      applyGroup(g.id, g.memberExtIds);
    }
  };

  const handleSaveCurrent = () => {
    if (!groupsDoc) return;
    const name = window.prompt("Name this group:", "Sales");
    if (!name || !name.trim()) return;
    const id = nextGroupId(groupsDoc);
    const color = COLOR_CYCLE[groupsDoc.groups.length % COLOR_CYCLE.length]!;
    const newGroup: Group = {
      id,
      name: name.trim(),
      color,
      memberExtIds: Array.from(selectedRepIds),
    };
    upsert(newGroup, groupsDoc);
    setActiveGroupId(id);
  };

  const handleUpdateActive = () => {
    if (!groupsDoc || !activeGroup) return;
    const next: Group = { ...activeGroup, memberExtIds: Array.from(selectedRepIds) };
    upsert(next, groupsDoc);
  };

  const handleMenu = (group: Group, action: "rename" | "recolor" | "delete") => {
    if (!groupsDoc) return;
    if (action === "rename") {
      const name = window.prompt("Rename group:", group.name);
      if (!name || !name.trim() || name === group.name) return;
      upsert({ ...group, name: name.trim() }, groupsDoc);
    } else if (action === "recolor") {
      const i = COLOR_CYCLE.indexOf(group.color);
      const next = COLOR_CYCLE[(i + 1) % COLOR_CYCLE.length]!;
      upsert({ ...group, color: next }, groupsDoc);
    } else if (action === "delete") {
      if (!window.confirm(`Delete group "${group.name}"?`)) return;
      persist(withRemovedGroup(groupsDoc, group.id));
      if (activeGroupId === group.id) clearSelection();
    }
  };

  const groups = groupsDoc?.groups ?? [];

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-card/40 px-3 py-2 backdrop-blur-sm">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Users className="h-3.5 w-3.5" />
        Groups
      </span>

      <button
        type="button"
        onClick={() => clearSelection()}
        className={cn(
          "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors",
          selectedRepIds.size === 0
            ? "bg-white/10 text-foreground ring-white/15"
            : "text-muted-foreground ring-white/10 hover:bg-white/5",
        )}
      >
        All
        <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] tabular-nums">
          {allReps.length}
        </span>
      </button>

      <div className="flex flex-wrap gap-2">
        <AnimatePresence initial={false}>
          {groups.map((g) => (
            <motion.div
              key={g.id}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="group"
            >
              <GroupChip
                group={g}
                active={activeGroupId === g.id}
                matchesSelection={matchesActive}
                totalReps={allReps.length}
                onClick={() => handleApply(g)}
                onMenu={(action) => handleMenu(g, action)}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {activeGroup && !matchesActive && (
          <button
            type="button"
            onClick={handleUpdateActive}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/30 transition-colors hover:bg-emerald-500/25"
          >
            <Save className="h-3 w-3" />
            Update {activeGroup.name}
          </button>
        )}
        {hasCustomSelection && !activeGroup && (
          <button
            type="button"
            onClick={handleSaveCurrent}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/30 transition-colors hover:bg-emerald-500/25"
          >
            <FolderPlus className="h-3 w-3" />
            Save selection ({selectedRepIds.size}) as group
          </button>
        )}
        {activeGroup && matchesActive && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="h-3 w-3 text-emerald-400" />
            Saved
          </span>
        )}
      </div>
    </div>
  );
}
