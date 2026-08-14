import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, Settings2, Users } from "lucide-react";
import { useGroups } from "@/hooks/use-groups";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";

// Group selector at the top of the Dashboard. Single-select. Persists to
// localStorage via the ui-store. No group = no data shown (that's enforced
// on the page, not here).
export function GroupSelector() {
  const [open, setOpen] = useState(false);
  const { data: doc } = useGroups();
  const groups = doc?.groups ?? [];
  const activeGroupId = useUiStore((s) => s.activeGroupId);
  const applyGroup = useUiStore((s) => s.applyGroup);
  const setActive = useUiStore((s) => s.setActiveGroupId);

  const active = groups.find((g) => g.id === activeGroupId) ?? null;

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-[0.78rem] font-medium tracking-wide transition-colors",
          active
            ? "border-border/70 bg-navy-800/70 text-foreground hover:border-gold-500/40 hover:bg-navy-700/80"
            : "border-gold-500/40 bg-gold-950/40 text-gold-100 hover:border-gold-500/60 hover:bg-gold-950/60",
        )}
      >
        <Users className="h-3 w-3" />
        {active ? active.name : "Select group"}
        <ChevronDown className="h-3 w-3 opacity-70" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div className="surface-elevated absolute left-0 z-40 mt-2 w-64 rounded-md border border-border/70 p-1.5">
            <div className="eyebrow px-2 pb-1 pt-1">Groups</div>
            {groups.length === 0 ? (
              <div className="p-3 text-xs text-muted-foreground">
                No groups yet.{" "}
                <Link
                  to="/groups"
                  onClick={() => setOpen(false)}
                  className="text-gold-300 underline underline-offset-2 decoration-gold-500/50"
                >
                  Create one
                </Link>{" "}
                to start.
              </div>
            ) : (
              <ul className="max-h-72 overflow-y-auto py-0.5">
                {groups.map((g) => {
                  const isActive = g.id === activeGroupId;
                  return (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => {
                          applyGroup(g.id, g.memberExtIds);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-[0.8rem]",
                          isActive
                            ? "bg-navy-700/80 text-foreground"
                            : "text-foreground/85 hover:bg-navy-800/70",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={colorDot(g.color)} />
                          <span className="truncate">{g.name}</span>
                        </span>
                        <span className="flex-shrink-0 text-[0.7rem] tabular-nums text-muted-foreground">
                          {g.memberExtIds.length} rep
                          {g.memberExtIds.length === 1 ? "" : "s"}
                        </span>
                        {isActive && (
                          <Check className="h-3.5 w-3.5 flex-shrink-0 text-gold-400" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-1 border-t border-border/60 p-1 pt-1.5">
              <Link
                to="/groups"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-[0.72rem] uppercase tracking-[0.14em] text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Manage groups
              </Link>
              {active && (
                <button
                  type="button"
                  onClick={() => {
                    setActive(null);
                    setOpen(false);
                  }}
                  className="w-full rounded-sm px-2.5 py-1.5 text-left text-[0.72rem] uppercase tracking-[0.14em] text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
                >
                  Clear selection
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function colorDot(color: string): string {
  // We map every legacy color name to the new private-banking palette.
  const map: Record<string, string> = {
    emerald: "h-2 w-2 rounded-full bg-emerald-400",
    violet: "h-2 w-2 rounded-full bg-violet-400",
    amber: "h-2 w-2 rounded-full bg-gold-400",
    sky: "h-2 w-2 rounded-full bg-sky-400",
    rose: "h-2 w-2 rounded-full bg-rose-400",
    teal: "h-2 w-2 rounded-full bg-teal-400",
  };
  return map[color] ?? map.emerald!;
}
