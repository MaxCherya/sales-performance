import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/dist/style.css";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Preset = {
  key: string;
  label: string;
  /** Returns [start, end] for the preset (both inclusive midnight semantics). */
  range: (now: Date) => [Date, Date];
};

function startOfDayLocal(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDayLocal(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

const PRESETS: Preset[] = [
  {
    key: "last14",
    label: "Last 14 days",
    range: (now) => [startOfDayLocal(addDays(now, -13)), now],
  },
  {
    key: "last90",
    label: "Last 90 days",
    range: (now) => [startOfDayLocal(addDays(now, -89)), now],
  },
  {
    key: "qtd",
    label: "Quarter to date",
    range: (now) => {
      const q = Math.floor(now.getMonth() / 3);
      const start = new Date(now.getFullYear(), q * 3, 1);
      return [start, now];
    },
  },
  {
    key: "ytd",
    label: "Year to date",
    range: (now) => [new Date(now.getFullYear(), 0, 1), now],
  },
  {
    key: "lastQuarter",
    label: "Last quarter",
    range: (now) => {
      const q = Math.floor(now.getMonth() / 3);
      const startMonth = (q - 1 + 4) % 4;
      const year = q === 0 ? now.getFullYear() - 1 : now.getFullYear();
      const start = new Date(year, startMonth * 3, 1);
      const end = endOfDayLocal(new Date(year, startMonth * 3 + 3, 0));
      return [start, end];
    },
  },
];

function fmt(d: Date | undefined): string {
  if (!d) return "—";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function daysBetween(a: Date, b: Date): number {
  return Math.round(Math.abs(b.getTime() - a.getTime()) / 86400000) + 1;
}

export function CustomRangePicker({
  open,
  onClose,
  initialRange,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  /** Pre-fill the calendar; null = nothing selected. */
  initialRange: { from: Date | null; to: Date | null } | null;
  onApply: (start: Date, end: Date) => void;
}) {
  const [selected, setSelected] = useState<DateRange | undefined>(undefined);
  const today = useMemo(() => new Date(), []);

  // Reset selection whenever the modal re-opens so the user starts clean
  // (otherwise hopping in and out preserves stale half-selections).
  useEffect(() => {
    if (open) {
      setSelected(
        initialRange?.from && initialRange.to
          ? { from: initialRange.from, to: initialRange.to }
          : undefined,
      );
    }
  }, [open, initialRange]);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function applyPreset(p: Preset) {
    const [from, to] = p.range(today);
    setSelected({ from, to });
  }

  function handleApply() {
    if (!selected?.from || !selected?.to) return;
    const start = startOfDayLocal(selected.from);
    const end = endOfDayLocal(selected.to);
    onApply(start, end);
  }

  const dayCount =
    selected?.from && selected?.to ? daysBetween(selected.from, selected.to) : 0;

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            className="fixed inset-0 z-[60] bg-navy-950/80 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.div
            key="panel"
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[70] flex items-center justify-center px-4"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
          >
            <div
              className="surface-elevated relative w-full max-w-4xl overflow-hidden rounded-lg border border-border/70 shadow-[0_25px_80px_-20px_rgba(16,185,129,0.25)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="gold-rule" />
              {/* Aurora-style backdrop accent */}
              <div className="pointer-events-none absolute -inset-px overflow-hidden">
                <div className="absolute -top-32 left-1/3 h-[280px] w-[280px] rounded-full bg-emerald-500/20 blur-3xl" />
                <div className="absolute -bottom-24 -left-12 h-[240px] w-[240px] rounded-full bg-violet-500/15 blur-3xl" />
                <div className="absolute -right-12 top-1/4 h-[220px] w-[220px] rounded-full bg-sky-500/10 blur-3xl" />
              </div>

              <div className="relative flex flex-col gap-4 p-6 sm:p-8">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
                      <CalendarRange className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="eyebrow">Range</div>
                      <h2 className="font-display text-[1.35rem] font-normal tracking-tight text-foreground">
                        Pick a custom range
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Choose any start and end date — the dashboard rebuilds against RingCentral, Teams, Outlook, and Dynamics for that exact window.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-navy-800/70 hover:text-foreground"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Body */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
                  {/* Presets sidebar */}
                  <div className="flex flex-col gap-1">
                    <div className="eyebrow mb-1 flex items-center gap-1.5 px-2">
                      <Sparkles className="h-3 w-3 text-emerald-300" />
                      Quick picks
                    </div>
                    {PRESETS.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => applyPreset(p)}
                        className={cn(
                          "rounded-lg px-3 py-2 text-left text-sm transition-colors",
                          "text-foreground/80 hover:bg-navy-800/70 hover:text-foreground",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Calendar */}
                  <div className="rounded-lg border border-border/70 bg-navy-900/50 p-4">
                    <DayPicker
                      mode="range"
                      numberOfMonths={2}
                      selected={selected}
                      onSelect={setSelected}
                      disabled={{ after: today }}
                      defaultMonth={selected?.from ?? addDays(today, -30)}
                      weekStartsOn={1}
                      classNames={DAY_PICKER_CLASS_NAMES}
                      components={{
                        Chevron: ({ orientation, ...rest }) =>
                          orientation === "left" ? (
                            <ChevronLeft className="h-4 w-4" {...(rest as object)} />
                          ) : (
                            <ChevronRight className="h-4 w-4" {...(rest as object)} />
                          ),
                      }}
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="mt-1 flex flex-col items-stretch gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-muted-foreground">
                    {selected?.from && selected?.to ? (
                      <span>
                        <span className="font-medium text-foreground">
                          {fmt(selected.from)}
                        </span>{" "}
                        <span className="text-muted-foreground/60">→</span>{" "}
                        <span className="font-medium text-foreground">
                          {fmt(selected.to)}
                        </span>{" "}
                        <span className="ml-1 inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {dayCount} day{dayCount === 1 ? "" : "s"}
                        </span>
                      </span>
                    ) : selected?.from ? (
                      <span>
                        Start:{" "}
                        <span className="font-medium text-foreground">
                          {fmt(selected.from)}
                        </span>{" "}
                        — now pick an end date
                      </span>
                    ) : (
                      <span>Click a day to start, then click another to finish.</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 sm:justify-end">
                    <Button variant="outline" onClick={onClose}>
                      Cancel
                    </Button>
                    <Button
                      onClick={handleApply}
                      disabled={!selected?.from || !selected?.to}
                    >
                      Apply range
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * Tailwind class names for react-day-picker v9. Mirrors the dashboard's dark
 * accent so it doesn't look out of place. Range middle days get a subtle
 * emerald wash; endpoints get a stronger ring.
 */
const DAY_PICKER_CLASS_NAMES = {
  root: "rdp-root text-sm text-foreground",
  months: "flex flex-col gap-6 sm:flex-row sm:gap-8",
  month: "flex flex-col gap-2",
  month_caption: "flex items-center justify-center px-2 py-1 text-sm font-semibold",
  caption_label: "text-foreground",
  nav: "absolute top-2 right-2 flex items-center gap-1",
  button_previous:
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-navy-800/70 hover:text-foreground",
  button_next:
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-navy-800/70 hover:text-foreground",
  month_grid: "border-collapse",
  weekdays: "",
  weekday:
    "w-9 pb-1 text-center text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted-foreground/70",
  week: "",
  day: "p-0",
  day_button:
    "inline-flex h-9 w-9 items-center justify-center rounded-md text-sm text-foreground/85 transition-colors hover:bg-navy-800/70 hover:text-foreground",
  selected: "!bg-emerald-500/30 !text-emerald-100 hover:!bg-emerald-500/40",
  range_start: "rounded-l-full",
  range_end: "rounded-r-full",
  range_middle:
    "!rounded-none !bg-emerald-500/10 !text-foreground hover:!bg-emerald-500/15",
  today: "ring-1 ring-emerald-400/60",
  outside: "text-muted-foreground/30",
  disabled: "cursor-not-allowed text-muted-foreground/30 hover:!bg-transparent",
  hidden: "invisible",
} as const;
