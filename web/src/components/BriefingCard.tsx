import { ArrowDownRight, ArrowUpRight, Minus, Phone, Video } from "lucide-react";
import type { GroupKpiResponse } from "@/lib/api";
import { cn } from "@/lib/utils";

// Briefing panel — the "morning report" card, top of Overview. Reads as a
// single ledger page: gold top rule, eyebrow, four hero numbers set in the
// display face, delta chips underneath. No gradients, no glow.
export function BriefingCard({
  primary,
  comparison,
  rangeLabel,
}: {
  primary: GroupKpiResponse;
  // Same shape from the previous period — used for delta indicators.
  comparison?: GroupKpiResponse;
  rangeLabel: string;
}) {
  const t = primary.totals;
  const p = comparison?.totals;

  return (
    <div className="surface-card relative overflow-hidden rounded-lg border border-border/70">
      {/* Gold signature rule along the top — the letterhead cue. */}
      <div className="gold-rule w-full" />
      <div className="pattern-guilloche relative">
        {/* Header strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="gold-pip" />
            <span className="eyebrow">Live briefing · {rangeLabel}</span>
          </div>
          <div className="text-[0.72rem] uppercase tracking-[0.14em] text-muted-foreground">
            Group{"  "}
            <span className="text-foreground/90 normal-case tracking-normal">
              {primary.group.name}
            </span>
            <span className="mx-2 text-border">·</span>
            {primary.group.memberCount} rep
            {primary.group.memberCount === 1 ? "" : "s"}
          </div>
        </div>

        {/* Four hero KPIs — a formal financial-report row. */}
        <div className="grid grid-cols-2 divide-border/50 px-0 md:grid-cols-4 md:divide-x">
          <HeroStat
            label="Calls (external)"
            value={t.calls.toLocaleString()}
            delta={p ? computeDelta(t.calls, p.calls) : null}
            icon={<Phone className="h-3 w-3" />}
          />
          <HeroStat
            label="Meetings attended"
            value={t.meetings.toLocaleString()}
            delta={p ? computeDelta(t.meetings, p.meetings) : null}
            icon={<Video className="h-3 w-3" />}
            subtitle={
              t.meetingsScheduled > t.meetings
                ? `${t.meetingsScheduled - t.meetings} pending / no-show`
                : `${t.meetingsScheduled} scheduled`
            }
          />
          <HeroStat
            label="Activity time"
            value={formatHM(t.callTalkSec / 60 + t.meetingMin)}
            delta={
              p
                ? computeDelta(
                    t.callTalkSec / 60 + t.meetingMin,
                    p.callTalkSec / 60 + p.meetingMin,
                  )
                : null
            }
            subtitle={`${formatHM(t.callTalkSec / 60)} calls · ${formatHM(t.meetingMin)} meetings`}
          />
          <HeroStat
            label="Connect rate"
            value={t.calls > 0 ? `${Math.round(t.connectRate * 100)}%` : "—"}
            delta={
              p && p.calls > 0
                ? computeDelta(t.connectRate * 100, p.connectRate * 100, true)
                : null
            }
            subtitle="Connected of attempted"
          />
        </div>
      </div>
    </div>
  );
}

interface Delta {
  pct: number;
  isAbsolute?: boolean;
}

function computeDelta(now: number, prev: number, isPercent = false): Delta {
  if (prev === 0 && now === 0) return { pct: 0 };
  if (prev === 0) return { pct: now > 0 ? 100 : 0 };
  if (isPercent) {
    return { pct: now - prev, isAbsolute: true };
  }
  return { pct: ((now - prev) / prev) * 100 };
}

function HeroStat({
  label,
  value,
  delta,
  subtitle,
  icon,
}: {
  label: string;
  value: string;
  delta: Delta | null;
  subtitle?: string;
  icon?: React.ReactNode;
}) {
  const positive = delta ? delta.pct > 0.5 : false;
  const negative = delta ? delta.pct < -0.5 : false;
  const flat = delta ? Math.abs(delta.pct) <= 0.5 : true;
  return (
    <div className="px-6 py-6">
      <div className="eyebrow flex items-center gap-1.5 text-muted-foreground/90">
        <span className="text-gold-500/80">{icon}</span>
        <span className="text-muted-foreground">{label}</span>
      </div>
      <div className="display-num mt-3 text-[2.75rem] text-foreground">{value}</div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        {delta !== null && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-sm border px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums",
              positive &&
                "border-emerald-500/25 bg-emerald-950/50 text-emerald-200",
              negative && "border-rose-500/30 bg-rose-950/60 text-rose-200",
              flat && "border-border/60 bg-navy-800/70 text-muted-foreground",
            )}
          >
            {positive && <ArrowUpRight className="h-2.5 w-2.5" />}
            {negative && <ArrowDownRight className="h-2.5 w-2.5" />}
            {flat && <Minus className="h-2.5 w-2.5" />}
            {delta.isAbsolute
              ? `${delta.pct > 0 ? "+" : ""}${delta.pct.toFixed(1)} pp`
              : `${delta.pct > 0 ? "+" : ""}${Math.round(delta.pct)}%`}
          </span>
        )}
        {subtitle && (
          <span className="text-[0.72rem] text-muted-foreground">{subtitle}</span>
        )}
      </div>
    </div>
  );
}

function formatHM(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
