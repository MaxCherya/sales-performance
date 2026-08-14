import { motion } from "motion/react";
import { ArrowDownLeft, ArrowUpRight, Phone, PhoneMissed, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CallsByHourChart } from "./CallsByHourChart";
import { DirectionSplitChart } from "./DirectionSplitChart";
import { LiveCallFeed } from "./LiveCallFeed";
import { PerformanceDetails } from "./PerformanceDetails";
import { RepComparison } from "./RepComparison";
import { useUiStore } from "@/stores/ui-store";
import { formatDuration, formatPercent, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AggregatedStats, RepStats } from "@/lib/types";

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

function StatTile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border/70 bg-navy-900/50 p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="text-muted-foreground/80">{icon}</span>
        {label}
      </div>
      <div className="ledger-num text-[1.85rem] text-foreground">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function RepHeroCard({ rep }: { rep: RepStats }) {
  const totalCalls = rep.outboundTotal + rep.inboundTotal;
  return (
    <Card className="overflow-hidden">
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <div
            className={cn(
              "flex h-16 w-16 items-center justify-center rounded-lg border border-gold-500/30 bg-navy-900/70 text-xl font-semibold text-gold-200",
            )}
          >
            {rep.initials}
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">{rep.name}</div>
            <div className="text-xs text-muted-foreground">
              Last call {formatRelativeTime(rep.lastCallAt)}
            </div>
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            icon={<Phone className="h-3.5 w-3.5" />}
            label="Total calls"
            value={totalCalls}
            hint={`${rep.outboundTotal} out · ${rep.inboundTotal} in`}
          />
          <StatTile
            icon={<ArrowUpRight className="h-3.5 w-3.5" />}
            label="Talk time"
            value={formatDuration(rep.totalTalkSec)}
          />
          <StatTile
            icon={<ArrowDownLeft className="h-3.5 w-3.5" />}
            label="Connect rate"
            value={
              <Badge
                variant={
                  rep.connectRate >= 0.6
                    ? "success"
                    : rep.connectRate >= 0.3
                      ? "warn"
                      : "outline"
                }
              >
                {formatPercent(rep.connectRate, 0)}
              </Badge>
            }
          />
          <StatTile
            icon={<PhoneMissed className="h-3.5 w-3.5" />}
            label="Missed"
            value={
              rep.missed > 0 ? (
                <span className="text-rose-400">{rep.missed}</span>
              ) : (
                <span className="text-muted-foreground">0</span>
              )
            }
          />
        </div>
      </CardContent>
    </Card>
  );
}

export function FocusView({
  scopedStats,
  allReps,
  totalUnfilteredCalls,
}: {
  scopedStats: AggregatedStats;
  allReps: RepStats[];
  totalUnfilteredCalls: number;
}) {
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const selectedReps = scopedStats.reps;
  const isSingle = selectedRepIds.size === 1;
  const showHourly = scopedStats.hourly.length > 0;

  const subtitleText =
    selectedRepIds.size === 1
      ? "Individual focus"
      : `${selectedRepIds.size} reps · combined`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-400/20 bg-emerald-500/[0.04] px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-emerald-200">Focus view</div>
          <div className="text-xs text-emerald-200/70">{subtitleText}</div>
        </div>
        <button
          type="button"
          onClick={clearSelection}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-navy-800/70 px-3 py-1.5 text-xs font-medium text-foreground/85 transition-colors hover:bg-navy-700/70"
        >
          <X className="h-3.5 w-3.5" />
          Back to full dashboard
        </button>
      </div>

      {isSingle && selectedReps[0] ? <RepHeroCard rep={selectedReps[0]} /> : null}
      {!isSingle && selectedReps.length > 0 ? <RepComparison reps={selectedReps} /> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          {showHourly ? (
            <CallsByHourChart stats={scopedStats} />
          ) : (
            <DirectionSplitChart stats={scopedStats} />
          )}
        </div>
        <div className="lg:col-span-2">
          <PerformanceDetails scopedStats={scopedStats} allReps={allReps} />
        </div>
      </div>

      <LiveCallFeed
        calls={scopedStats.calls}
        filtered={true}
        totalUnfiltered={totalUnfilteredCalls}
      />
    </motion.div>
  );
}
