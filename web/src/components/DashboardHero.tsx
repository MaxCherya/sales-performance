import type { ReactNode } from "react";
import type { GroupKpiResponse } from "@/lib/api";

// Compact page header used above certain dashboards. Reads as the top of
// a financial-report page: eyebrow, group name in Fraunces, and a gold
// hairline separating it from the three-metric summary band below.
export function DashboardHero({
  data,
  rangeLabel,
  controls,
}: {
  data: GroupKpiResponse | undefined;
  rangeLabel: string;
  controls: ReactNode;
}) {
  const groupName = data?.group.name ?? "Sales Performance";
  const memberCount = data?.group.memberCount ?? 0;
  const t = data?.totals;

  return (
    <header>
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
        <div>
          <div className="eyebrow">Commercial performance</div>
          <h1 className="mt-2 font-display text-[2.25rem] font-normal leading-tight tracking-tight text-foreground">
            {groupName}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {rangeLabel} · {memberCount} rep{memberCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">{controls}</div>
      </div>

      {t && <div className="gold-rule w-full" />}

      {t && (
        <div className="grid grid-cols-1 gap-8 pt-8 sm:grid-cols-3">
          <PrimaryStat
            label="External outbound calls"
            value={t.calls.toLocaleString()}
            subtitle={
              t.calls > 0
                ? `${Math.round(t.connectRate * 100)}% connect rate`
                : "no calls in this window"
            }
          />
          <PrimaryStat
            label="Meetings attended"
            value={t.meetings.toLocaleString()}
            subtitle={
              t.meetingsScheduled > t.meetings
                ? `of ${t.meetingsScheduled} scheduled`
                : "attended"
            }
          />
          <PrimaryStat
            label="Total activity time"
            value={formatHM(t.callTalkSec / 60 + t.meetingMin)}
            subtitle={`${formatHM(t.callTalkSec / 60)} calls · ${formatHM(t.meetingMin)} meetings`}
          />
        </div>
      )}
    </header>
  );
}

function PrimaryStat({
  label,
  value,
  subtitle,
}: {
  label: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="display-num mt-3 text-[3rem] text-foreground">{value}</div>
      {subtitle && (
        <div className="mt-2 text-[0.72rem] text-muted-foreground">
          {subtitle}
        </div>
      )}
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
