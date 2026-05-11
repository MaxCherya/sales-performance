import { Briefcase, CalendarClock, Mail, Phone, Target, Timer, TrendingUp, Users } from "lucide-react";
import { KpiCard } from "./KpiCard";
import { formatDuration, formatPercent } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import type { AggregatedStats } from "@/lib/types";

export function KpiGrid({ stats }: { stats: AggregatedStats }) {
  const currency = useCurrency();
  const t = stats.totals;
  const meetings = t.meetings;
  const email = t.email;
  const dyn = t.dynamics;
  const showSecondRow = !!(meetings || email || dyn);

  return (
    <div className="flex flex-col gap-4">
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

      {showSecondRow && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {meetings && (
            <KpiCard
              label="Teams meetings"
              value={meetings.count}
              icon={CalendarClock}
              accent="sky"
              subtitle={`${formatDuration(meetings.totalMinutes * 60)} scheduled`}
            />
          )}
          {email && (
            <KpiCard
              label="Emails (sent + recv)"
              value={email.sent + email.received}
              icon={Mail}
              accent="violet"
              subtitle={`${email.sent.toLocaleString()} sent · ${email.received.toLocaleString()} received`}
            />
          )}
          {dyn && (
            <>
              <KpiCard
                label="CRM activities"
                value={dyn.activities}
                icon={Briefcase}
                accent="teal"
                subtitle="phonecalls + emails + appts + tasks"
              />
              <KpiCard
                label="Pipeline value (open)"
                value={dyn.openValue}
                icon={TrendingUp}
                accent="primary"
                formatter={(n) => formatMoney(n, currency)}
                subtitle={`${dyn.opportunitiesOpen} open · ${dyn.opportunitiesWon} won · ${dyn.opportunitiesLost} lost`}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
