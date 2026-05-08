import { motion } from "motion/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Crown, Scale } from "lucide-react";
import { formatDuration, formatPercent, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RepStats } from "@/lib/types";

const palette = [
  "bg-emerald-500/20 text-emerald-300 ring-emerald-400/30",
  "bg-violet-500/20 text-violet-300 ring-violet-400/30",
  "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  "bg-sky-500/20 text-sky-300 ring-sky-400/30",
  "bg-rose-500/20 text-rose-300 ring-rose-400/30",
  "bg-teal-500/20 text-teal-300 ring-teal-400/30",
];

function avatarPalette(extId: string): string {
  let h = 0;
  for (let i = 0; i < extId.length; i++) h = (h * 31 + extId.charCodeAt(i)) >>> 0;
  return palette[h % palette.length]!;
}

function totalCalls(r: RepStats): number {
  return r.outboundTotal + r.inboundTotal;
}

interface MetricDef {
  key: string;
  label: string;
  /** higher value = better (gold) */
  higherIsBetter: boolean;
  getValue: (r: RepStats) => number;
  formatValue: (v: number) => string;
  barTone: "emerald" | "violet" | "amber" | "rose";
}

const METRICS: MetricDef[] = [
  {
    key: "calls",
    label: "Calls",
    higherIsBetter: true,
    getValue: totalCalls,
    formatValue: (v) => v.toString(),
    barTone: "emerald",
  },
  {
    key: "talk",
    label: "Talk time",
    higherIsBetter: true,
    getValue: (r) => r.totalTalkSec,
    formatValue: formatDuration,
    barTone: "violet",
  },
  {
    key: "avg",
    label: "Avg call",
    higherIsBetter: true,
    getValue: (r) => r.avgDurationSec,
    formatValue: formatDuration,
    barTone: "amber",
  },
  {
    key: "connect",
    label: "Connect rate",
    higherIsBetter: true,
    getValue: (r) => r.connectRate,
    formatValue: (v) => formatPercent(v, 0),
    barTone: "emerald",
  },
  {
    key: "missed",
    label: "Missed",
    higherIsBetter: false,
    getValue: (r) => r.missed,
    formatValue: (v) => v.toString(),
    barTone: "rose",
  },
];

const BAR_TONE: Record<MetricDef["barTone"], string> = {
  emerald: "bg-emerald-400/70",
  violet: "bg-violet-400/70",
  amber: "bg-amber-400/70",
  rose: "bg-rose-400/70",
};

function MetricRow({
  metric,
  rep,
  max,
  isLeader,
}: {
  metric: MetricDef;
  rep: RepStats;
  max: number;
  isLeader: boolean;
}) {
  const value = metric.getValue(rep);
  const ratio =
    max <= 0
      ? 0
      : metric.higherIsBetter
        ? value / max
        : 1 - value / max; // for "missed" the leader has shortest bar pulled to longest
  const barWidth = Math.max(0, Math.min(100, ratio * 100));
  const dim = !metric.higherIsBetter && value === 0;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{metric.label}</span>
        <span className="flex items-center gap-1 font-semibold tabular-nums text-foreground">
          {isLeader && (
            <Crown className="h-3 w-3 text-amber-300" aria-label="leader" />
          )}
          {metric.formatValue(value)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            BAR_TONE[metric.barTone],
            dim && "opacity-40",
          )}
          style={{ width: `${Math.max(2, barWidth)}%` }}
        />
      </div>
    </div>
  );
}

function findLeaderExtIds(reps: RepStats[]): Record<string, string | null> {
  const leaders: Record<string, string | null> = {};
  for (const m of METRICS) {
    let bestRep: RepStats | null = null;
    let bestVal = m.higherIsBetter ? -Infinity : Infinity;
    for (const r of reps) {
      const v = m.getValue(r);
      const better = m.higherIsBetter ? v > bestVal : v < bestVal;
      if (better) {
        bestVal = v;
        bestRep = r;
      }
    }
    // Don't crown a leader if the metric is meaningless (everyone at 0)
    const allZero = reps.every((r) => m.getValue(r) === 0);
    leaders[m.key] = allZero ? null : (bestRep?.extId ?? null);
  }
  return leaders;
}

export function RepComparison({ reps }: { reps: RepStats[] }) {
  if (reps.length < 2) return null;

  const sorted = [...reps].sort((a, b) => totalCalls(b) - totalCalls(a));
  const maxes: Record<string, number> = {};
  for (const m of METRICS) {
    maxes[m.key] = Math.max(...sorted.map((r) => m.getValue(r)), 0);
  }
  const leaders = findLeaderExtIds(sorted);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <Scale className="h-4 w-4 text-emerald-300" />
        <CardTitle>Side-by-side</CardTitle>
        <span className="ml-auto text-xs text-muted-foreground">
          {sorted.length} reps · bars relative to top performer
        </span>
      </CardHeader>
      <CardContent>
        <div
          className={cn(
            "grid gap-3",
            sorted.length === 2
              ? "grid-cols-1 sm:grid-cols-2"
              : sorted.length === 3
                ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
          )}
        >
          {sorted.map((rep, idx) => (
            <motion.div
              key={rep.extId}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.04 }}
              className="flex flex-col gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-4"
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-1",
                    avatarPalette(rep.extId),
                  )}
                >
                  {rep.initials}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">{rep.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    Last call {formatRelativeTime(rep.lastCallAt)}
                  </div>
                </div>
              </div>
              <div className="space-y-2.5">
                {METRICS.map((m) => (
                  <MetricRow
                    key={m.key}
                    metric={m}
                    rep={rep}
                    max={maxes[m.key]!}
                    isLeader={leaders[m.key] === rep.extId}
                  />
                ))}
              </div>
            </motion.div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
