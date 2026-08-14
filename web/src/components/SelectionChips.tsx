import { AnimatePresence, motion } from "motion/react";
import { Filter, X } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import type { RepStats } from "@/lib/types";

const palette = [
  "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30",
  "bg-violet-500/15 text-violet-300 ring-violet-400/30",
  "bg-amber-500/15 text-amber-300 ring-amber-400/30",
  "bg-sky-500/15 text-sky-300 ring-sky-400/30",
  "bg-rose-500/15 text-rose-300 ring-rose-400/30",
  "bg-teal-500/15 text-teal-300 ring-teal-400/30",
];

function avatarPalette(extId: string): string {
  let h = 0;
  for (let i = 0; i < extId.length; i++) h = (h * 31 + extId.charCodeAt(i)) >>> 0;
  return palette[h % palette.length]!;
}

export function SelectionChips({ allReps }: { allReps: RepStats[] }) {
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const toggleRep = useUiStore((s) => s.toggleRep);
  const clearSelection = useUiStore((s) => s.clearSelection);

  if (selectedRepIds.size === 0) return null;

  const selectedReps = allReps.filter((r) => selectedRepIds.has(r.extId));

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-500/[0.04] px-3 py-2.5"
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
        <Filter className="h-3.5 w-3.5" />
        Filtering
      </span>
      <AnimatePresence initial={false}>
        {selectedReps.map((rep) => (
          <motion.button
            type="button"
            key={rep.extId}
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            onClick={() => toggleRep(rep.extId)}
            className={cn(
              "group inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs ring-1 transition-colors hover:brightness-125",
              avatarPalette(rep.extId),
            )}
          >
            <span className="font-semibold">{rep.initials}</span>
            <span className="font-medium">{rep.name}</span>
            <X className="h-3 w-3 opacity-60 transition-opacity group-hover:opacity-100" />
          </motion.button>
        ))}
      </AnimatePresence>
      <button
        type="button"
        onClick={clearSelection}
        className="ml-auto rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-navy-800/70 hover:text-foreground"
      >
        Clear all
      </button>
    </motion.div>
  );
}
