import { useState } from "react";
import { Calendar, ChevronDown, Check } from "lucide-react";
import { RANGE_LABELS, type TimeRange } from "@/lib/types";
import { cn } from "@/lib/utils";

const QUICK_PRESETS: TimeRange[] = ["today", "yesterday", "week", "month"];
const EXTRA_PRESETS: TimeRange[] = [
  "quarter",
  "thisMonth",
  "lastMonth",
  "thisYear",
  "lastYear",
];

// Segmented date-range control. Four common presets inline, the rest behind
// a "More" popover. Active preset is marked with a gold underline instead
// of a filled pill — matches the tab treatment elsewhere.
export function DateRangeSelector({
  range,
  customStart,
  customEnd,
  onChange,
}: {
  range: TimeRange;
  customStart: string | null;
  customEnd: string | null;
  onChange: (input: {
    range: TimeRange;
    customStart?: string | null;
    customEnd?: string | null;
  }) => void;
}) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const isCustom = range === "custom";
  const showsInline = QUICK_PRESETS.includes(range);
  const displayLabel =
    isCustom && customStart && customEnd
      ? `${formatShortDate(customStart)} → ${formatShortDate(customEnd)}`
      : RANGE_LABELS[range];

  return (
    <div className="flex items-center gap-0.5 rounded-sm border border-border/70 bg-navy-800/60 p-0.5">
      {QUICK_PRESETS.map((r) => (
        <button
          key={r}
          type="button"
          onClick={() =>
            onChange({ range: r, customStart: null, customEnd: null })
          }
          className={cn(
            "relative rounded-sm px-3 py-1.5 text-[0.78rem] font-medium transition-colors",
            range === r
              ? "bg-navy-700/90 text-foreground shadow-[inset_0_-1px_0_0_oklch(0.78_0.095_82/0.70)]"
              : "text-muted-foreground hover:bg-navy-800/70 hover:text-foreground",
          )}
        >
          {RANGE_LABELS[r]}
        </button>
      ))}

      <div className="relative">
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          className={cn(
            "flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[0.78rem] font-medium transition-colors",
            !showsInline
              ? "bg-navy-700/90 text-foreground shadow-[inset_0_-1px_0_0_oklch(0.78_0.095_82/0.70)]"
              : "text-muted-foreground hover:bg-navy-800/70 hover:text-foreground",
          )}
        >
          <Calendar className="h-3 w-3" />
          <span>{showsInline ? "More" : displayLabel}</span>
          <ChevronDown className="h-3 w-3 opacity-70" />
        </button>

        {popoverOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setPopoverOpen(false)}
              aria-hidden
            />
            <div className="surface-elevated absolute right-0 z-40 mt-2 w-72 rounded-md border border-border/70 p-2">
              <div className="eyebrow px-2 pb-1 pt-1">Presets</div>
              {EXTRA_PRESETS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    onChange({
                      range: r,
                      customStart: null,
                      customEnd: null,
                    });
                    setPopoverOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-[0.8rem]",
                    range === r
                      ? "bg-navy-700/80 text-foreground"
                      : "text-foreground/85 hover:bg-navy-800/70",
                  )}
                >
                  <span>{RANGE_LABELS[r]}</span>
                  {range === r && (
                    <Check className="h-3.5 w-3.5 text-gold-400" />
                  )}
                </button>
              ))}

              <div className="mt-2 border-t border-border/60 pt-2">
                <div className="eyebrow px-2 pb-1">Custom range</div>
                <CustomRangeForm
                  initialStart={customStart}
                  initialEnd={customEnd}
                  onApply={(start, end) => {
                    onChange({
                      range: "custom",
                      customStart: start,
                      customEnd: end,
                    });
                    setPopoverOpen(false);
                  }}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CustomRangeForm({
  initialStart,
  initialEnd,
  onApply,
}: {
  initialStart: string | null;
  initialEnd: string | null;
  onApply: (start: string, end: string) => void;
}) {
  const [start, setStart] = useState(isoToDateInput(initialStart) ?? "");
  const [end, setEnd] = useState(isoToDateInput(initialEnd) ?? "");
  const disabled = !start || !end || start > end;
  return (
    <div className="space-y-1.5 px-2 pb-1">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[0.7rem]">
          <div className="mb-1 text-muted-foreground">From</div>
          <input
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            max={end || undefined}
            className="w-full rounded-sm border border-border/70 bg-navy-950/60 px-2 py-1.5 text-xs text-foreground focus:border-gold-500/50 focus:outline-none"
          />
        </label>
        <label className="text-[0.7rem]">
          <div className="mb-1 text-muted-foreground">To</div>
          <input
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            min={start || undefined}
            className="w-full rounded-sm border border-border/70 bg-navy-950/60 px-2 py-1.5 text-xs text-foreground focus:border-gold-500/50 focus:outline-none"
          />
        </label>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          const startIso = new Date(start + "T00:00:00").toISOString();
          const endIso = new Date(end + "T23:59:59.999").toISOString();
          onApply(startIso, endIso);
        }}
        className={cn(
          "mt-1 w-full rounded-sm py-1.5 text-[0.75rem] font-medium",
          disabled
            ? "cursor-not-allowed border border-border/40 bg-navy-900/40 text-muted-foreground"
            : "border border-gold-500/40 bg-navy-800/70 text-gold-100 hover:border-gold-500/60 hover:bg-navy-700/80",
        )}
      >
        Apply
      </button>
    </div>
  );
}

function isoToDateInput(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
