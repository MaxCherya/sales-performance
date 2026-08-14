import { useMemo, useState } from "react";
import {
  Check,
  Loader2,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useGroups, useSaveGroups, nextGroupId, withUpsertedGroup, withRemovedGroup } from "@/hooks/use-groups";
import { useQuery } from "@tanstack/react-query";
import { fetchRepMapping } from "@/lib/api";
import type { Group, GroupColor } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";

const COLORS: GroupColor[] = ["emerald", "violet", "amber", "sky", "rose", "teal"];

// Dedicated Groups management page. Left column = list of groups (+ create).
// Right column = member editor for the selected group (search all reps,
// click to add/remove). Explicit, dead-simple UX to replace the old
// "click-a-leaderboard-row then hit save" flow.
export function GroupsPage() {
  const { data: doc, isLoading } = useGroups();
  const saveGroups = useSaveGroups();
  const applyGroup = useUiStore((s) => s.applyGroup);
  const activeGroupId = useUiStore((s) => s.activeGroupId);

  const [editingId, setEditingId] = useState<string | null>(null);
  const groups = doc?.groups ?? [];
  const editing = groups.find((g) => g.id === editingId) ?? groups[0] ?? null;
  const currentId = editing?.id ?? null;

  const repsQuery = useQuery({
    queryKey: ["rep-mapping"],
    queryFn: fetchRepMapping,
    staleTime: 60_000,
  });
  const allReps = repsQuery.data?.rcReps ?? [];

  const createGroup = async () => {
    if (!doc) return;
    const id = nextGroupId(doc);
    const next = withUpsertedGroup(doc, {
      id,
      name: `Group ${doc.groups.length + 1}`,
      color: COLORS[doc.groups.length % COLORS.length]!,
      memberExtIds: [],
    });
    await saveGroups.mutateAsync(next);
    setEditingId(id);
  };

  const updateGroup = async (patch: Partial<Group>) => {
    if (!doc || !editing) return;
    const merged: Group = { ...editing, ...patch };
    await saveGroups.mutateAsync(withUpsertedGroup(doc, merged));
  };

  const deleteGroup = async (id: string) => {
    if (!doc) return;
    if (!confirm("Delete this group? This can't be undone.")) return;
    await saveGroups.mutateAsync(withRemovedGroup(doc, id));
    if (editingId === id) setEditingId(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="border-b border-border/60 pb-6">
        <div className="eyebrow mb-2">Groups</div>
        <div className="font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
          Team Groups
        </div>
        <div className="mt-1 text-sm text-muted-foreground">
          Groups scope the Dashboard + TV Mode. Nothing shows unless the
          viewer picks one.
        </div>
      </header>

      {isLoading ? (
        <div className="text-xs text-muted-foreground">Loading…</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="surface-card rounded-lg border border-border/70 p-2">
            <button
              type="button"
              onClick={createGroup}
              disabled={saveGroups.isPending}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-gold-400 bg-gold-500 px-3 py-2 text-sm font-medium text-navy-950 hover:bg-gold-400 disabled:opacity-50"
            >
              {saveGroups.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              New group
            </button>
            <ul className="mt-2 space-y-0.5">
              {groups.length === 0 ? (
                <li className="p-3 text-xs text-muted-foreground">
                  No groups yet. Create your first above.
                </li>
              ) : (
                groups.map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setEditingId(g.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm",
                        currentId === g.id
                          ? "border border-gold-500/40 bg-navy-800/70 text-foreground"
                          : "border border-transparent text-foreground/85 hover:bg-navy-800/60",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={colorClass(g.color)} />
                        <span className="truncate">{g.name}</span>
                      </span>
                      <span className="flex-shrink-0 text-[11px] text-muted-foreground">
                        {g.memberExtIds.length}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </aside>

          {editing ? (
            <GroupEditor
              key={editing.id}
              group={editing}
              allReps={allReps}
              onSaveName={(name) => updateGroup({ name })}
              onSaveColor={(color) => updateGroup({ color })}
              onToggleMember={(extId) => {
                const has = editing.memberExtIds.includes(extId);
                updateGroup({
                  memberExtIds: has
                    ? editing.memberExtIds.filter((x) => x !== extId)
                    : [...editing.memberExtIds, extId],
                });
              }}
              onDelete={() => deleteGroup(editing.id)}
              onUseNow={() => applyGroup(editing.id, editing.memberExtIds)}
              isActive={editing.id === activeGroupId}
              saving={saveGroups.isPending}
              repsLoading={repsQuery.isLoading}
            />
          ) : (
            <div className="surface-card flex items-center justify-center rounded-lg border border-border/70 p-10 text-sm text-muted-foreground">
              Create or pick a group on the left to edit its members.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function GroupEditor({
  group,
  allReps,
  onSaveName,
  onSaveColor,
  onToggleMember,
  onDelete,
  onUseNow,
  isActive,
  saving,
  repsLoading,
}: {
  group: Group;
  allReps: { extId: string; name: string; email: string | null }[];
  onSaveName: (name: string) => void;
  onSaveColor: (color: GroupColor) => void;
  onToggleMember: (extId: string) => void;
  onDelete: () => void;
  onUseNow: () => void;
  isActive: boolean;
  saving: boolean;
  repsLoading: boolean;
}) {
  const [name, setName] = useState(group.name);
  const [query, setQuery] = useState("");

  const memberSet = useMemo(() => new Set(group.memberExtIds), [group.memberExtIds]);
  const members = allReps.filter((r) => memberSet.has(r.extId));
  const nonMembers = allReps.filter((r) => !memberSet.has(r.extId));
  const filtered = query
    ? nonMembers.filter(
        (r) =>
          r.name.toLowerCase().includes(query.toLowerCase()) ||
          (r.email?.toLowerCase().includes(query.toLowerCase()) ?? false),
      )
    : nonMembers;

  return (
    <div className="surface-card rounded-lg border border-border/70 p-5">
      <div className="gold-rule mb-4" />
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name.trim() !== group.name && onSaveName(name.trim())}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          className="rounded-md border border-border/70 bg-navy-800/70 px-3 py-1.5 font-display text-[1.15rem] font-normal tracking-tight text-foreground focus:border-gold-500/55 focus:outline-none"
        />
        <div className="flex items-center gap-1">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onSaveColor(c)}
              className={cn(
                "h-4 w-4 rounded-full ring-2 transition-all",
                colorFill(c),
                group.color === c ? "ring-gold-400" : "ring-transparent hover:ring-border/70",
              )}
              aria-label={c}
            />
          ))}
        </div>
        {saving && (
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> saving
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onUseNow}
            disabled={isActive}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium",
              isActive
                ? "cursor-default border border-gold-500/40 bg-gold-950/40 text-gold-200"
                : "border border-gold-400 bg-gold-500 text-navy-950 hover:bg-gold-400",
            )}
          >
            {isActive ? "Currently active" : "Use for Dashboard"}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md p-1 text-muted-foreground hover:bg-rose-950/40 hover:text-rose-200"
            title="Delete group"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Members side */}
        <section>
          <div className="mb-2 flex items-center gap-2 eyebrow">
            <Users className="h-3 w-3" />
            Members
            <span className="rounded-md bg-navy-800/70 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-foreground/70">
              {members.length}
            </span>
          </div>
          {members.length === 0 ? (
            <div className="rounded-md border border-border/70 bg-navy-900/50 p-4 text-center text-xs text-muted-foreground">
              No members yet. Add some from the right →
            </div>
          ) : (
            <ul className="space-y-1">
              {members.map((r) => (
                <li
                  key={r.extId}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-navy-900/50 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm text-foreground">{r.name}</div>
                    {r.email && (
                      <div className="truncate text-[10px] text-muted-foreground">
                        {r.email}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleMember(r.extId)}
                    className="rounded-md p-1 text-muted-foreground hover:bg-rose-950/40 hover:text-rose-200"
                    title="Remove"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Search + add side */}
        <section>
          <div className="mb-2 flex items-center gap-2 eyebrow">
            <Plus className="h-3 w-3" />
            Add reps
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email…"
              className="w-full rounded-md border border-border/70 bg-navy-800/70 py-1.5 pl-7 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-gold-500/55 focus:outline-none"
            />
          </div>
          <div className="mt-2 max-h-[50vh] overflow-y-auto">
            {repsLoading ? (
              <div className="p-3 text-xs text-muted-foreground">Loading reps…</div>
            ) : filtered.length === 0 ? (
              <div className="p-3 text-xs text-muted-foreground">
                {query ? "No matches." : "Everyone is already in this group."}
              </div>
            ) : (
              <ul className="space-y-1">
                {filtered.map((r) => (
                  <li key={r.extId}>
                    <button
                      type="button"
                      onClick={() => onToggleMember(r.extId)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-navy-800/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm text-foreground">
                          {r.name}
                        </div>
                        {r.email && (
                          <div className="truncate text-[10px] text-muted-foreground">
                            {r.email}
                          </div>
                        )}
                      </div>
                      <Check className="h-3.5 w-3.5 flex-shrink-0 text-gold-300 opacity-0 hover:opacity-100" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function colorClass(color: string): string {
  return colorFill(color) + " h-2 w-2 rounded-full";
}

function colorFill(color: string): string {
  const map: Record<string, string> = {
    emerald: "bg-emerald-400",
    violet: "bg-violet-400",
    amber: "bg-amber-400",
    sky: "bg-sky-400",
    rose: "bg-rose-400",
    teal: "bg-teal-400",
  };
  return map[color] ?? map.emerald!;
}
