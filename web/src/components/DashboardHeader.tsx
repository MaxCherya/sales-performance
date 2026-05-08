import { ConnectionStatus } from "./ConnectionStatus";
import { useUiStore } from "@/stores/ui-store";
import { Calendar, ChevronDown, Phone } from "lucide-react";
import { RANGE_LABELS, RANGE_ORDER, type TimeRange } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";

function RangePicker() {
  const range = useUiStore((s) => s.range);
  const setRange = useUiStore((s) => s.setRange);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-card/60 px-3 py-1.5 text-sm font-medium text-foreground/90 backdrop-blur-sm transition-colors hover:bg-white/5"
      >
        <Calendar className="h-4 w-4 text-muted-foreground" />
        {RANGE_LABELS[range]}
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 z-30 mt-2 min-w-[180px] overflow-hidden rounded-xl border border-white/10 bg-card/95 p-1 text-sm shadow-2xl backdrop-blur-xl"
          >
            {RANGE_ORDER.map((r) => {
              const selected = r === range;
              return (
                <li key={r}>
                  <button
                    type="button"
                    onClick={() => {
                      setRange(r as TimeRange);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors",
                      selected
                        ? "bg-emerald-500/15 text-emerald-200"
                        : "text-foreground/85 hover:bg-white/5",
                    )}
                  >
                    <span>{RANGE_LABELS[r]}</span>
                    {selected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    )}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

export function DashboardHeader({ generatedAt }: { generatedAt?: string }) {
  const range = useUiStore((s) => s.range);

  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
          <Phone className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Sales Performance
          </h1>
          <p className="text-sm text-muted-foreground">RingCentral · live</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <RangePicker />
        <ConnectionStatus range={range} generatedAt={generatedAt} />
      </div>
    </header>
  );
}
