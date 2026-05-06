import { Phone, Timer, Target, Users } from "lucide-react";
import { KpiCard } from "./KpiCard";
import { formatDuration, formatPercent } from "@/lib/format";
import type { AggregatedStats } from "@/lib/types";

export function KpiGrid({ stats }: { stats: AggregatedStats }) {
  const t = stats.totals;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        label="Total calls"
        value={t.calls}
        icon={Phone}
        accent="primary"
        subtitle={`${t.outbound} out · ${t.inbound} in · ${t.missed} missed`}
      />
      <KpiCard
        label="Avg call length"
        value={t.avgDurationSec}
        icon={Timer}
        accent="violet"
        formatter={(n) => formatDuration(Math.round(n))}
        subtitle={`${formatDuration(t.totalTalkSec)} total talk time`}
      />
      <KpiCard
        label="Connect rate"
        value={t.connectRate}
        icon={Target}
        accent="amber"
        formatter={(n) => formatPercent(n, 0)}
        subtitle="Calls connected vs. attempted"
      />
      <KpiCard
        label="Active reps"
        value={t.activeReps}
        icon={Users}
        accent="rose"
        subtitle="With at least 1 call in window"
      />
    </div>
  );
}
