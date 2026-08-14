import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Gauge, ArrowUpRight, ArrowDownLeft, Clock, TrendingUp, Calendar } from "lucide-react";
import { formatClockTime, formatDuration, formatRelativeTime } from "@/lib/format";
import { extendedMetrics } from "@/lib/scope";
import { useUiStore } from "@/stores/ui-store";
import type { AggregatedStats, RepStats } from "@/lib/types";
import { cn } from "@/lib/utils";

function formatHour(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  if (h < 12) return `${h} AM`;
  return `${h - 12} PM`;
}

interface MetricRowProps {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}

function MetricRow({ icon, label, value, hint }: MetricRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/70 py-2.5 last:border-0">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-navy-800/70 text-muted-foreground">
          {icon}
        </span>
        <span className="truncate text-sm text-muted-foreground">{label}</span>
      </div>
      <div className="flex flex-col items-end gap-0.5 text-right">
        <span className="text-sm font-semibold tabular-nums text-foreground">{value}</span>
        {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
      </div>
    </div>
  );
}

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

export function PerformanceDetails({
  scopedStats,
  allReps,
}: {
  scopedStats: AggregatedStats;
  allReps: RepStats[];
}) {
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const m = extendedMetrics(scopedStats);

  const headerSubtitle =
    selectedRepIds.size === 0
      ? `Whole team · ${allReps.length} reps`
      : selectedRepIds.size === 1
        ? "Individual"
        : `${selectedRepIds.size} reps selected`;

  const singleRep =
    selectedRepIds.size === 1
      ? allReps.find((r) => selectedRepIds.has(r.extId)) ?? null
      : null;

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center gap-2">
        <Gauge className="h-4 w-4 text-emerald-300" />
        <div className="flex-1">
          <CardTitle>Performance details</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">{headerSubtitle}</p>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {singleRep && (
          <div className="mb-3 flex items-center gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-3">
            <div
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full border border-gold-500/30 bg-navy-900/70 text-sm font-semibold text-gold-200",
              )}
            >
              {singleRep.initials}
            </div>
            <div className="min-w-0">
              <div className="truncate font-semibold text-foreground">{singleRep.name}</div>
              <div className="text-xs text-muted-foreground">
                Last call {formatRelativeTime(singleRep.lastCallAt)}
              </div>
            </div>
          </div>
        )}

        {scopedStats.totals.calls === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            No calls in this window.
          </div>
        ) : (
          <div className="flex flex-col">
            <MetricRow
              icon={<Clock className="h-3.5 w-3.5" />}
              label="Median call length"
              value={
                m.medianDurationSec === null ? "—" : formatDuration(m.medianDurationSec)
              }
              hint={`across ${m.totalConnected} connected`}
            />
            <MetricRow
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              label="Longest call"
              value={
                m.longestCall === null ? "—" : formatDuration(m.longestCall.durationSec)
              }
              hint={
                m.longestCall === null
                  ? undefined
                  : `${m.longestCall.repName} · ${formatRelativeTime(m.longestCall.startTime)}`
              }
            />
            <MetricRow
              icon={<ArrowUpRight className="h-3.5 w-3.5" />}
              label="Avg outbound length"
              value={m.avgOutboundSec === null ? "—" : formatDuration(m.avgOutboundSec)}
            />
            <MetricRow
              icon={<ArrowDownLeft className="h-3.5 w-3.5" />}
              label="Avg inbound length"
              value={m.avgInboundSec === null ? "—" : formatDuration(m.avgInboundSec)}
            />
            {scopedStats.hourly.length > 0 && (
              <MetricRow
                icon={<TrendingUp className="h-3.5 w-3.5" />}
                label="Peak hour"
                value={m.peakHour === null ? "—" : formatHour(m.peakHour.hour)}
                hint={m.peakHour === null ? undefined : `${m.peakHour.calls} calls`}
              />
            )}
            <MetricRow
              icon={<Calendar className="h-3.5 w-3.5" />}
              label="First call"
              value={m.firstCall === null ? "—" : formatClockTime(m.firstCall.startTime)}
              hint={
                m.firstCall === null
                  ? undefined
                  : selectedRepIds.size === 1
                    ? formatRelativeTime(m.firstCall.startTime)
                    : m.firstCall.repName
              }
            />
            <MetricRow
              icon={<Calendar className="h-3.5 w-3.5" />}
              label="Last call"
              value={m.lastCall === null ? "—" : formatClockTime(m.lastCall.startTime)}
              hint={
                m.lastCall === null
                  ? undefined
                  : selectedRepIds.size === 1
                    ? formatRelativeTime(m.lastCall.startTime)
                    : m.lastCall.repName
              }
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
