import { ConnectionStatus } from "./ConnectionStatus";
import { CustomRangePicker } from "./CustomRangePicker";
import { useUiStore } from "@/stores/ui-store";
import { Calendar, CalendarRange, ChevronDown } from "lucide-react";
import { RANGE_LABELS, RANGE_ORDER, type TimeRange } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";

function formatCustomLabel(startIso: string | null, endIso: string | null): string {
  if (!startIso || !endIso) return RANGE_LABELS.custom;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${fmt(startIso)} → ${fmt(endIso)}`;
}

function RangePicker() {
  const range = useUiStore((s) => s.range);
  const customStart = useUiStore((s) => s.customStart);
  const customEnd = useUiStore((s) => s.customEnd);
  const setRange = useUiStore((s) => s.setRange);
  const setCustomRange = useUiStore((s) => s.setCustomRange);
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const label =
    range === "custom" ? formatCustomLabel(customStart, customEnd) : RANGE_LABELS[range];

  return (
    <>
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="surface-card inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground/90 transition-colors hover:bg-navy-800/70"
        >
          <Calendar className="h-4 w-4 text-muted-foreground" />
          {label}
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
              className="surface-elevated absolute right-0 z-30 mt-2 min-w-[200px] overflow-hidden rounded-lg border border-border/70 p-1 text-sm shadow-2xl"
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
                          : "text-foreground/85 hover:bg-navy-800/70",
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
              <li className="my-1 border-t border-border/70" />
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setCustomOpen(true);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors",
                    range === "custom"
                      ? "bg-emerald-500/15 text-emerald-200"
                      : "text-foreground/85 hover:bg-navy-800/70",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <CalendarRange className="h-3.5 w-3.5 text-emerald-300" />
                    Custom range…
                  </span>
                  {range === "custom" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              </li>
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      <CustomRangePicker
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        initialRange={
          customStart && customEnd
            ? { from: new Date(customStart), to: new Date(customEnd) }
            : null
        }
        onApply={(start, end) => {
          setCustomRange(start.toISOString(), end.toISOString());
          setCustomOpen(false);
        }}
      />
    </>
  );
}

export function DashboardHeader({ generatedAt }: { generatedAt?: string }) {
  const range = useUiStore((s) => s.range);

  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="eyebrow">Overview</div>
        <h1 className="font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
          Dashboard
        </h1>
        <p className="text-sm text-muted-foreground">
          Live RingCentral activity for your team
        </p>
      </div>
      <div className="flex items-center gap-3">
        <RangePicker />
        <ConnectionStatus range={range} generatedAt={generatedAt} />
      </div>
    </header>
  );
}
