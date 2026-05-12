import {
  Briefcase,
  CalendarClock,
  CheckSquare,
  Mail,
  MailPlus,
  Phone,
  PhoneCall,
  Target,
  Timer,
  TrendingUp,
  Users,
} from "lucide-react";
import { KpiCard } from "./KpiCard";
import { MetricInfo, type MetricKey } from "./MetricInfo";
import { formatDuration, formatPercent } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import type { AggregatedStats } from "@/lib/types";

export function KpiGrid({ stats }: { stats: AggregatedStats }) {
  const currency = useCurrency();
  const t = stats.totals;
  const meetings = t.meetings;
  // Hide the email tile only for "today" — Microsoft's reports API publishes
  // each day's data ~24h after it ends, so today is permanently unavailable.
  // Yesterday and older windows now resolve correctly from per-day snapshots.
  const email = stats.range === "today" ? undefined : t.email;
  const dyn = t.dynamics;
  const showSecondRow = !!(meetings || email || dyn);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Calls"
          value={t.calls}
          icon={Phone}
          accent="primary"
          subtitle={`${t.outbound} out · ${t.inbound} in · ${t.missed} missed · via RingCentral`}
          metricKey="calls"
        />
        <KpiCard
          label="Avg call length"
          value={t.avgDurationSec}
          icon={Timer}
          accent="violet"
          formatter={(n) => formatDuration(Math.round(n))}
          subtitle={`${formatDuration(t.totalTalkSec)} total talk time`}
          metricKey="avgCallLength"
        />
        <KpiCard
          label="Connect rate"
          value={t.connectRate}
          icon={Target}
          accent="amber"
          formatter={(n) => formatPercent(n, 0)}
          subtitle="Calls connected vs. attempted"
          metricKey="connectRate"
        />
        <KpiCard
          label="Active reps"
          value={t.activeReps}
          icon={Users}
          accent="rose"
          subtitle="With at least 1 call in window"
          metricKey="activeReps"
        />
      </div>

      {showSecondRow && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {meetings && (
            <KpiCard
              label="Online meetings"
              value={meetings.count}
              icon={CalendarClock}
              accent="sky"
              subtitle={`${formatDuration(meetings.totalMinutes * 60)} scheduled · Microsoft Teams`}
              metricKey="onlineMeetings"
            />
          )}
          {email && (
            <KpiCard
              label="Mailbox emails"
              value={email.sent + email.received}
              icon={Mail}
              accent="violet"
              subtitle={`${email.sent.toLocaleString()} sent · ${email.received.toLocaleString()} received · Outlook / M365`}
              metricKey="mailboxEmails"
            />
          )}
          {dyn && (
            <>
              <CrmBreakdownTile total={dyn.activities} breakdown={dyn.activityBreakdown} />
              <KpiCard
                label="Open pipeline"
                value={dyn.openValue}
                icon={TrendingUp}
                accent="primary"
                formatter={(n) => formatMoney(n, currency)}
                subtitle={`${dyn.opportunitiesOpen} open · ${dyn.opportunitiesWon} won · ${dyn.opportunitiesLost} lost · Dynamics`}
                metricKey="openPipeline"
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CrmBreakdownTile({
  total,
  breakdown,
}: {
  total: number;
  breakdown: {
    phonecall: number;
    email: number;
    appointment: number;
    task: number;
  };
}) {
  const items: {
    icon: React.ElementType;
    label: string;
    value: number;
    tone: string;
    metricKey: MetricKey;
  }[] = [
    {
      icon: PhoneCall,
      label: "Calls",
      value: breakdown.phonecall,
      tone: "text-emerald-300",
      metricKey: "crmCallsLogged",
    },
    {
      icon: MailPlus,
      label: "Emails",
      value: breakdown.email,
      tone: "text-violet-300",
      metricKey: "crmEmailsLogged",
    },
    {
      icon: CalendarClock,
      label: "Appts",
      value: breakdown.appointment,
      tone: "text-sky-300",
      metricKey: "crmAppointments",
    },
    {
      icon: CheckSquare,
      label: "Tasks",
      value: breakdown.task,
      tone: "text-amber-300",
      metricKey: "crmTasks",
    },
  ];
  return (
    <div className="relative overflow-hidden rounded-xl border border-white/5 bg-gradient-to-br from-teal-500/[0.06] via-teal-500/[0.02] to-transparent p-4">
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          CRM-logged touches
          <MetricInfo metricKey="crmTouches" />
        </span>
        <Briefcase className="h-4 w-4 text-teal-300" />
      </div>
      <div className="text-3xl font-semibold tabular-nums text-foreground">
        {total.toLocaleString()}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-white/5 pt-2">
        {items.map(({ icon: Icon, label, value, tone, metricKey }) => (
          <div
            key={label}
            className="flex items-center justify-between text-xs"
          >
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Icon className={`h-3 w-3 ${tone}`} />
              {label}
              <MetricInfo metricKey={metricKey} />
            </div>
            <span className="font-semibold tabular-nums text-foreground">
              {value.toLocaleString()}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[10px] text-muted-foreground">
        Activities logged in Dynamics 365
      </div>
    </div>
  );
}
