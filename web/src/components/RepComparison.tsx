import { motion } from "motion/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Briefcase,
  CalendarClock,
  Crown,
  Mail,
  Phone,
  Scale,
} from "lucide-react";
import { formatDuration, formatPercent, formatRelativeTime } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import { MetricInfo, type MetricKey } from "./MetricInfo";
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

type BarTone = "emerald" | "violet" | "amber" | "rose" | "sky" | "teal";

interface MetricDef {
  key: string;
  label: string;
  /** higher value = better (gold) */
  higherIsBetter: boolean;
  getValue: (r: RepStats) => number;
  formatValue: (v: number, currency: string) => string;
  barTone: BarTone;
  helpKey?: MetricKey;
}

interface SectionDef {
  key: string;
  title: string;
  icon: React.ElementType;
  accent: string;
  metrics: MetricDef[];
}

const SECTIONS: SectionDef[] = [
  {
    key: "rc",
    title: "RingCentral",
    icon: Phone,
    accent: "text-emerald-300",
    metrics: [
      {
        key: "calls",
        label: "Calls",
        higherIsBetter: true,
        getValue: totalCalls,
        formatValue: (v) => v.toString(),
        barTone: "emerald",
        helpKey: "calls",
      },
      {
        key: "talk",
        label: "Talk time",
        higherIsBetter: true,
        getValue: (r) => r.totalTalkSec,
        formatValue: (v) => formatDuration(v),
        barTone: "violet",
        helpKey: "talkTime",
      },
      {
        key: "avg",
        label: "Avg call",
        higherIsBetter: true,
        getValue: (r) => r.avgDurationSec,
        formatValue: (v) => formatDuration(v),
        barTone: "amber",
        helpKey: "avgCallLength",
      },
      {
        key: "connect",
        label: "Connect rate",
        higherIsBetter: true,
        getValue: (r) => r.connectRate,
        formatValue: (v) => formatPercent(v, 0),
        barTone: "emerald",
        helpKey: "connectRate",
      },
      {
        key: "missed",
        label: "Missed",
        higherIsBetter: false,
        getValue: (r) => r.missed,
        formatValue: (v) => v.toString(),
        barTone: "rose",
        helpKey: "missedCalls",
      },
    ],
  },
  {
    key: "teams",
    title: "Microsoft Teams",
    icon: CalendarClock,
    accent: "text-sky-300",
    metrics: [
      {
        key: "mtgCount",
        label: "Online meetings",
        higherIsBetter: true,
        getValue: (r) => r.meetings?.count ?? 0,
        formatValue: (v) => v.toString(),
        barTone: "sky",
        helpKey: "onlineMeetings",
      },
      {
        key: "mtgMin",
        label: "Time scheduled",
        higherIsBetter: true,
        getValue: (r) => r.meetings?.totalMinutes ?? 0,
        formatValue: (v) => formatDuration(v * 60),
        barTone: "sky",
        helpKey: "meetingScheduled",
      },
    ],
  },
  {
    key: "outlook",
    title: "Outlook / M365",
    icon: Mail,
    accent: "text-violet-300",
    metrics: [
      {
        key: "mailSent",
        label: "Emails sent",
        higherIsBetter: true,
        getValue: (r) => r.email?.sent ?? 0,
        formatValue: (v) => v.toLocaleString(),
        barTone: "violet",
        helpKey: "emailsSent",
      },
      {
        key: "mailRecv",
        label: "Emails received",
        higherIsBetter: true,
        getValue: (r) => r.email?.received ?? 0,
        formatValue: (v) => v.toLocaleString(),
        barTone: "violet",
        helpKey: "emailsReceived",
      },
    ],
  },
  {
    key: "dynamics",
    title: "Dynamics 365",
    icon: Briefcase,
    accent: "text-teal-300",
    metrics: [
      {
        key: "dynCalls",
        label: "Calls logged",
        higherIsBetter: true,
        getValue: (r) => r.dynamics?.activities.phonecall ?? 0,
        formatValue: (v) => v.toString(),
        barTone: "teal",
        helpKey: "crmCallsLogged",
      },
      {
        key: "dynEmails",
        label: "Emails logged",
        higherIsBetter: true,
        getValue: (r) => r.dynamics?.activities.email ?? 0,
        formatValue: (v) => v.toString(),
        barTone: "teal",
        helpKey: "crmEmailsLogged",
      },
      {
        key: "dynAppts",
        label: "Appointments",
        higherIsBetter: true,
        getValue: (r) => r.dynamics?.activities.appointment ?? 0,
        formatValue: (v) => v.toString(),
        barTone: "teal",
        helpKey: "crmAppointments",
      },
      {
        key: "dynTasks",
        label: "Tasks",
        higherIsBetter: true,
        getValue: (r) => r.dynamics?.activities.task ?? 0,
        formatValue: (v) => v.toString(),
        barTone: "teal",
        helpKey: "crmTasks",
      },
      {
        key: "openPipeline",
        label: "Open pipeline",
        higherIsBetter: true,
        getValue: (r) => r.dynamics?.opportunities.openValue ?? 0,
        formatValue: (v, currency) => formatMoney(v, currency, { compact: true }),
        barTone: "emerald",
        helpKey: "openPipeline",
      },
    ],
  },
];

const ALL_METRICS: MetricDef[] = SECTIONS.flatMap((s) => s.metrics);

const BAR_TONE: Record<BarTone, string> = {
  emerald: "bg-emerald-400/70",
  violet: "bg-violet-400/70",
  amber: "bg-amber-400/70",
  rose: "bg-rose-400/70",
  sky: "bg-sky-400/70",
  teal: "bg-teal-400/70",
};

function MetricRow({
  metric,
  rep,
  max,
  isLeader,
  currency,
}: {
  metric: MetricDef;
  rep: RepStats;
  max: number;
  isLeader: boolean;
  currency: string;
}) {
  const value = metric.getValue(rep);
  const ratio =
    max <= 0
      ? 0
      : metric.higherIsBetter
        ? value / max
        : 1 - value / max;
  const barWidth = Math.max(0, Math.min(100, ratio * 100));
  const dim = !metric.higherIsBetter && value === 0;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="flex items-center gap-1 text-muted-foreground">
          {metric.label}
          {metric.helpKey && <MetricInfo metricKey={metric.helpKey} />}
        </span>
        <span className="flex items-center gap-1 font-semibold tabular-nums text-foreground">
          {isLeader && (
            <Crown className="h-3 w-3 text-amber-300" aria-label="leader" />
          )}
          {metric.formatValue(value, currency)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-800/70">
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
  for (const m of ALL_METRICS) {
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
    const allZero = reps.every((r) => m.getValue(r) === 0);
    leaders[m.key] = allZero ? null : (bestRep?.extId ?? null);
  }
  return leaders;
}

export function RepComparison({ reps }: { reps: RepStats[] }) {
  const currency = useCurrency();
  if (reps.length < 2) return null;

  const sorted = [...reps].sort((a, b) => totalCalls(b) - totalCalls(a));
  const maxes: Record<string, number> = {};
  for (const m of ALL_METRICS) {
    maxes[m.key] = Math.max(...sorted.map((r) => m.getValue(r)), 0);
  }
  const leaders = findLeaderExtIds(sorted);

  // Drop sections that no rep has data for (e.g., if Microsoft integration is
  // disconnected, the whole Teams / Outlook / Dynamics blocks vanish rather
  // than rendering as a wall of zeros).
  const visibleSections = SECTIONS.filter((s) =>
    s.metrics.some((m) => (maxes[m.key] ?? 0) > 0),
  );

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
              className="flex flex-col gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-4"
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-gold-500/30 bg-navy-900/70 text-sm font-semibold text-gold-200",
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
              <div className="space-y-3">
                {visibleSections.map((section) => {
                  const Icon = section.icon;
                  return (
                    <div
                      key={section.key}
                      className="rounded-lg border border-border/70 bg-navy-900/50 p-2.5"
                    >
                      <div
                        className={cn(
                          "mb-2 flex items-center gap-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.14em]",
                          section.accent,
                        )}
                      >
                        <Icon className="h-3 w-3" />
                        {section.title}
                      </div>
                      <div className="space-y-2">
                        {section.metrics.map((m) => (
                          <MetricRow
                            key={m.key}
                            metric={m}
                            rep={rep}
                            max={maxes[m.key]!}
                            isLeader={leaders[m.key] === rep.extId}
                            currency={currency}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
