import { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Briefcase,
  CalendarClock,
  Check,
  Mail,
  Phone,
  TrendingUp,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricInfo, type MetricKey } from "./MetricInfo";
import { formatDuration, formatPercent, formatRelativeTime } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import { useUiStore } from "@/stores/ui-store";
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

function totalActivity(r: RepStats): number {
  const callScore = totalCalls(r);
  const meetingsScore = r.meetings?.count ?? 0;
  const emailScore = (r.email?.sent ?? 0) + (r.email?.received ?? 0);
  const dynScore = r.dynamics
    ? r.dynamics.activities.phonecall +
      r.dynamics.activities.email +
      r.dynamics.activities.appointment +
      r.dynamics.activities.task
    : 0;
  return callScore + meetingsScore * 2 + emailScore * 0.1 + dynScore;
}

type SortMode = "activity" | "calls" | "name";

export function RepRoster({ reps }: { reps: RepStats[] }) {
  const currency = useCurrency();
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const toggleRep = useUiStore((s) => s.toggleRep);
  const [sortMode, setSortMode] = useState<SortMode>("activity");

  const sorted = useMemo(() => {
    const copy = [...reps];
    if (sortMode === "name") {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === "calls") {
      copy.sort((a, b) => totalCalls(b) - totalCalls(a));
    } else {
      copy.sort((a, b) => totalActivity(b) - totalActivity(a));
    }
    return copy;
  }, [reps, sortMode]);

  if (reps.length === 0) return null;

  const filterActive = selectedRepIds.size > 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-300" />
          <CardTitle>Per-rep breakdown</CardTitle>
          <span className="text-xs text-muted-foreground">
            click a card to focus the dashboard on that rep
          </span>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-navy-800/70 p-1">
          {(
            [
              { key: "activity", label: "Activity" },
              { key: "calls", label: "Calls" },
              { key: "name", label: "Name" },
            ] as const
          ).map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSortMode(s.key)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                sortMode === s.key
                  ? "bg-emerald-500/15 text-emerald-200"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((rep) => {
            const isSelected = selectedRepIds.has(rep.extId);
            const dimmed = filterActive && !isSelected;
            return (
              <RepCard
                key={rep.extId}
                rep={rep}
                currency={currency}
                isSelected={isSelected}
                dimmed={dimmed}
                onClick={() => toggleRep(rep.extId)}
              />
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function RepCard({
  rep,
  currency,
  isSelected,
  dimmed,
  onClick,
}: {
  rep: RepStats;
  currency: string;
  isSelected: boolean;
  dimmed: boolean;
  onClick: () => void;
}) {
  const calls = totalCalls(rep);
  const acts = rep.dynamics?.activities;
  const opps = rep.dynamics?.opportunities;
  const meetings = rep.meetings;
  const email = rep.email;

  return (
    <motion.button
      type="button"
      layout
      onClick={onClick}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-4 text-left transition-colors",
        isSelected
          ? "border-emerald-400/40 bg-emerald-500/[0.05] hover:bg-emerald-500/[0.08]"
          : "border-border/70 bg-navy-900/50 hover:bg-navy-800/60",
        dimmed && "opacity-50",
      )}
    >
      {/* Identity */}
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-gold-500/30 bg-navy-900/70 text-xs font-semibold text-gold-200",
          )}
        >
          {rep.initials}
          {isSelected && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px] text-emerald-950 ring-2 ring-card">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">
            {rep.name}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Last call {formatRelativeTime(rep.lastCallAt)}
          </div>
        </div>
      </div>

      {/* RingCentral — calls */}
      <SourceSection
        icon={<Phone className="h-3 w-3" />}
        title="RingCentral"
        accent="emerald"
      >
        <Stat label="Calls" value={calls} metricKey="calls" />
        <Stat
          label="Out / In / Missed"
          value={`${rep.outboundTotal} · ${rep.inboundTotal} · ${rep.missed}`}
          metricKey="outboundCalls"
        />
        <Stat label="Talk time" value={formatDuration(rep.totalTalkSec)} metricKey="talkTime" />
        <Stat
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
          metricKey="connectRate"
        />
      </SourceSection>

      {/* Teams — meetings */}
      {meetings && (
        <SourceSection
          icon={<CalendarClock className="h-3 w-3" />}
          title="Microsoft Teams"
          accent="sky"
        >
          <Stat label="Online meetings" value={meetings.count} metricKey="onlineMeetings" />
          <Stat label="Scheduled" value={formatDuration(meetings.totalMinutes * 60)} metricKey="meetingScheduled" />
        </SourceSection>
      )}

      {/* Outlook — mailbox */}
      {email && (
        <SourceSection
          icon={<Mail className="h-3 w-3" />}
          title="Outlook / M365 mailbox"
          accent="violet"
        >
          <Stat label="Sent" value={email.sent.toLocaleString()} metricKey="emailsSent" />
          <Stat label="Received" value={email.received.toLocaleString()} metricKey="emailsReceived" />
        </SourceSection>
      )}

      {/* Dynamics — activities + pipeline */}
      {(acts || opps) && (
        <SourceSection
          icon={<Briefcase className="h-3 w-3" />}
          title="Dynamics 365 CRM"
          accent="teal"
        >
          {acts && (
            <>
              <Stat label="Calls logged" value={acts.phonecall} metricKey="crmCallsLogged" />
              <Stat label="Emails logged" value={acts.email} metricKey="crmEmailsLogged" />
              <Stat label="Appointments" value={acts.appointment} metricKey="crmAppointments" />
              <Stat label="Tasks" value={acts.task} metricKey="crmTasks" />
            </>
          )}
          {opps && (
            <>
              <Stat
                label="Open pipeline"
                value={formatMoney(opps.openValue, currency, { compact: true })}
                icon={<TrendingUp className="h-3 w-3 text-emerald-400" />}
                metricKey="openPipeline"
              />
              <Stat
                label="Opps"
                value={`${opps.open} open · ${opps.won} won · ${opps.lost} lost`}
                metricKey="oppsOpen"
              />
            </>
          )}
        </SourceSection>
      )}
    </motion.button>
  );
}

function SourceSection({
  icon,
  title,
  accent,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  accent: "emerald" | "sky" | "violet" | "teal";
  children: React.ReactNode;
}) {
  const accentClass = {
    emerald: "text-emerald-300",
    sky: "text-sky-300",
    violet: "text-violet-300",
    teal: "text-teal-300",
  }[accent];
  return (
    <div className="rounded-lg border border-border/70 bg-navy-900/50 p-2.5">
      <div className={cn("mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.14em]", accentClass)}>
        {icon}
        {title}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">{children}</div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  metricKey,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  metricKey?: MetricKey;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border/70 py-0.5 last:border-0">
      <span className="flex min-w-0 items-center gap-1 truncate text-muted-foreground">
        {label}
        {metricKey && <MetricInfo metricKey={metricKey} />}
      </span>
      <span className="flex items-center gap-1 font-semibold tabular-nums text-foreground">
        {icon}
        {value}
      </span>
    </div>
  );
}

// Suppress unused-import warning until we add a button-based "View detail" path.
void Button;
