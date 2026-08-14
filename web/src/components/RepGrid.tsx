import { useState } from "react";
import { Phone, PhoneCall, Video } from "lucide-react";
import type { GroupKpiResponse, KpiRep } from "@/lib/api";
import { useKpiSeries } from "@/hooks/use-kpis";
import { Sparkline } from "./Sparkline";
import { RepDetailModal } from "./RepDetailModal";
import { cn } from "@/lib/utils";

// Rep-first grid — the primary way to browse the team on the Overview page.
// Each rep is a card: monogram avatar (navy well + gold rule), name, 3 mini
// KPIs, 7-day sparkline. Click → full detail modal.
export function RepGrid({
  data,
  groupId,
}: {
  data: GroupKpiResponse;
  groupId: string;
}) {
  const [openRep, setOpenRep] = useState<KpiRep | null>(null);
  const seriesQuery = useKpiSeries(groupId, "calls", 7);
  const seriesByExt = new Map(
    (seriesQuery.data?.reps ?? []).map((r) => [r.extId, r.series]),
  );

  const reps = [...data.leaderboard].sort((a, b) => {
    const az = a.calls + a.meetings === 0 ? 1 : 0;
    const bz = b.calls + b.meetings === 0 ? 1 : 0;
    if (az !== bz) return az - bz;
    return b.calls - a.calls;
  });

  return (
    <>
      <section>
        <header className="mb-4 flex items-end justify-between gap-3">
          <div>
            <div className="eyebrow">The team</div>
            <h2 className="mt-1.5 font-display text-[1.35rem] font-normal tracking-tight text-foreground">
              Reps in {data.group.name}
            </h2>
          </div>
          <div className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground">
            {data.leaderboard.length} rep
            {data.leaderboard.length === 1 ? "" : "s"} · click for detail
          </div>
        </header>

        {reps.length === 0 ? (
          <div className="surface-card rounded-md border border-dashed border-border/60 p-10 text-center text-sm text-muted-foreground">
            No reps in this group. Add members in Groups.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {reps.map((r) => (
              <RepCard
                key={r.extId}
                rep={r}
                series={seriesByExt.get(r.extId) ?? []}
                onOpen={() => setOpenRep(r)}
              />
            ))}
          </div>
        )}
      </section>

      <RepDetailModal
        rep={openRep}
        group={data}
        onClose={() => setOpenRep(null)}
      />
    </>
  );
}

function RepCard({
  rep,
  series,
  onOpen,
}: {
  rep: KpiRep;
  series: number[];
  onOpen: () => void;
}) {
  const zero =
    rep.calls === 0 && rep.meetings === 0 && rep.meetingsScheduled === 0;
  const seriesTotal = series.reduce((a, b) => a + b, 0);
  const midpoint = Math.floor(series.length / 2);
  const firstHalf = series.slice(0, midpoint).reduce((a, b) => a + b, 0);
  const secondHalf = series.slice(midpoint).reduce((a, b) => a + b, 0);
  const trend =
    firstHalf === 0 && secondHalf === 0
      ? 0
      : firstHalf === 0
        ? 1
        : (secondHalf - firstHalf) / firstHalf;
  const trendClass =
    trend > 0.1
      ? "text-emerald-300"
      : trend < -0.1
        ? "text-rose-300"
        : "text-muted-foreground";
  const trendLabel =
    trend === 0 ? "flat" : `${trend > 0 ? "+" : ""}${Math.round(trend * 100)}%`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "surface-card group relative flex flex-col overflow-hidden rounded-lg border border-border/70 p-4 text-left transition-colors",
        "hover:border-gold-500/40",
        zero && "opacity-55",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-sm border border-gold-500/30 bg-navy-900/70 text-[0.75rem] font-semibold text-gold-200">
          {rep.initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-foreground">
            {rep.name}
          </div>
          <div className="mt-0.5 text-[0.68rem] uppercase tracking-[0.12em] text-muted-foreground">
            Ext {rep.extId}
          </div>
        </div>
        <div className={cn("text-right text-[0.72rem] font-medium tabular-nums", trendClass)}>
          {trendLabel}
          <div className="text-[0.58rem] uppercase tracking-[0.18em] text-muted-foreground">
            7d trend
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <MiniStat
          label="Calls"
          value={rep.calls.toString()}
          icon={<Phone className="h-3 w-3" />}
        />
        <MiniStat
          label="Meetings"
          value={
            rep.meetingsScheduled > rep.meetings
              ? `${rep.meetings}/${rep.meetingsScheduled}`
              : rep.meetings.toString()
          }
          icon={<Video className="h-3 w-3" />}
        />
        <MiniStat
          label="Talk"
          value={formatMin(rep.callTalkSec / 60)}
          icon={<PhoneCall className="h-3 w-3" />}
        />
      </div>

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-border/40 pt-3">
        <div className="text-[0.6rem] uppercase tracking-[0.18em] text-muted-foreground">
          {seriesTotal} calls · 7d
        </div>
        <div className="text-gold-400/90">
          <Sparkline values={series} width={92} height={22} />
        </div>
      </div>
    </button>
  );
}

function MiniStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-sm border border-border/50 bg-navy-900/50 px-2 py-1.5">
      <div className="flex items-center gap-1 text-[0.58rem] uppercase tracking-[0.14em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="ledger-num mt-0.5 text-[0.95rem] text-foreground">
        {value}
      </div>
    </div>
  );
}

function formatMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h${m}` : `${h}h`;
}
