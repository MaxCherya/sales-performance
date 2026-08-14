import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Phone,
  PhoneCall,
  TrendingUp,
  Users,
  Video,
  X,
} from "lucide-react";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import type { GroupKpiResponse, KpiRep } from "@/lib/api";
import { cn } from "@/lib/utils";

// Individual rep drill-down. Opens when an admin clicks a leaderboard row.
// Shows: KPI cards for this rep, benchmark bars, and comparison against
// group averages. Deliberately no drilldown-into-single-meeting/call inside
// this modal — that's what /meetings and the RingCentral drilldown do.
export function RepDetailModal({
  rep,
  group,
  onClose,
}: {
  rep: KpiRep | null;
  group: GroupKpiResponse | null;
  onClose: () => void;
}) {
  useBodyScrollLock(!!rep);
  useEffect(() => {
    if (!rep) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rep, onClose]);

  return (
    <AnimatePresence>
      {rep && group && <Inner rep={rep} group={group} onClose={onClose} />}
    </AnimatePresence>
  );
}

function Inner({
  rep,
  group,
  onClose,
}: {
  rep: KpiRep;
  group: GroupKpiResponse;
  onClose: () => void;
}) {
  const memberCount = group.leaderboard.length || 1;
  const groupAvg = {
    calls: group.totals.calls / memberCount,
    meetings: group.totals.meetings / memberCount,
    callTalkSec: group.totals.callTalkSec / memberCount,
    meetingMin: group.totals.meetingMin / memberCount,
    connectRate: group.totals.connectRate,
  };
  const rank = group.leaderboard
    .slice()
    .sort((a, b) => b.calls - a.calls)
    .findIndex((r) => r.extId === rep.extId) + 1;
  const bench = group.meetingMinBenchmarkPerRep;

  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-navy-950/80 backdrop-blur-md"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center px-4"
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="surface-elevated relative w-full max-w-3xl overflow-hidden rounded-lg border border-border/70 shadow-2xl"
        >
          <div className="gold-rule" />
          <header className="flex items-start gap-4 border-b border-border/70 px-6 py-5">
            <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-lg border border-gold-500/30 bg-navy-900/70 text-lg font-semibold text-gold-200">
              {rep.initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="eyebrow">
                Group: {group.group.name} · rank #{rank || "—"}
              </div>
              <div className="mt-0.5 font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
                {rep.name}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Extension {rep.extId}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="max-h-[75vh] overflow-y-auto p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard
                label="Calls (external outbound)"
                value={rep.calls.toLocaleString()}
                subtitle={compareToAvg(rep.calls, groupAvg.calls, "vs avg")}
                icon={<Phone className="h-3.5 w-3.5" />}
                tone="emerald"
              />
              <StatCard
                label="Meetings attended"
                value={
                  rep.meetingsScheduled > rep.meetings
                    ? `${rep.meetings} / ${rep.meetingsScheduled}`
                    : rep.meetings.toString()
                }
                subtitle={
                  rep.meetingsScheduled > 0
                    ? `${Math.round(rep.attendanceRate * 100)}% attended`
                    : "none scheduled"
                }
                icon={<Video className="h-3.5 w-3.5" />}
                tone="sky"
              />
              <StatCard
                label="Talk time"
                value={formatMin(rep.callTalkSec / 60)}
                subtitle={
                  rep.calls > 0
                    ? `avg ${formatMin(rep.callTalkSec / 60 / rep.calls)} / call`
                    : "no calls yet"
                }
                icon={<PhoneCall className="h-3.5 w-3.5" />}
                tone="emerald"
              />
              <StatCard
                label="Meeting time"
                value={formatMin(rep.meetingMin)}
                subtitle={`Target ${bench}m / day`}
                progress={Math.min(1, rep.meetingMin / bench)}
                icon={<Video className="h-3.5 w-3.5" />}
                tone="amber"
              />
              <StatCard
                label="Connect rate"
                value={rep.calls > 0 ? `${Math.round(rep.connectRate * 100)}%` : "—"}
                subtitle={
                  rep.calls > 0
                    ? compareToAvg(rep.connectRate * 100, groupAvg.connectRate * 100, "vs avg", "%")
                    : "no calls yet"
                }
                icon={<TrendingUp className="h-3.5 w-3.5" />}
                tone="violet"
              />
              <StatCard
                label="Attendance rate"
                value={
                  rep.meetingsScheduled > 0
                    ? `${Math.round(rep.attendanceRate * 100)}%`
                    : "—"
                }
                subtitle={
                  rep.meetingsScheduled > 0
                    ? `${rep.meetingsScheduled - rep.meetings} no-show / pending`
                    : "no meetings yet"
                }
                icon={<Users className="h-3.5 w-3.5" />}
                tone="sky"
              />
            </div>

            <section className="mt-6">
              <h3 className="eyebrow mb-2">
                vs group average
              </h3>
              <div className="space-y-2 rounded-lg border border-border/70 bg-navy-900/50 p-4">
                <ComparisonRow
                  label="Calls"
                  value={rep.calls}
                  avg={groupAvg.calls}
                  suffix=""
                />
                <ComparisonRow
                  label="Meetings"
                  value={rep.meetings}
                  avg={groupAvg.meetings}
                  suffix=""
                />
                <ComparisonRow
                  label="Talk time"
                  value={rep.callTalkSec / 60}
                  avg={groupAvg.callTalkSec / 60}
                  suffix="m"
                />
                <ComparisonRow
                  label="Meeting time"
                  value={rep.meetingMin}
                  avg={groupAvg.meetingMin}
                  suffix="m"
                />
              </div>
            </section>
          </div>
        </div>
      </motion.div>
    </>
  );
}

function StatCard({
  label,
  value,
  subtitle,
  icon,
  tone,
  progress,
}: {
  label: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  tone: "emerald" | "sky" | "amber" | "violet";
  progress?: number;
}) {
  const iconClass = {
    emerald: "text-emerald-300 bg-emerald-500/15 ring-emerald-400/30",
    sky: "text-sky-300 bg-sky-500/15 ring-sky-400/30",
    amber: "text-amber-300 bg-amber-500/15 ring-amber-400/30",
    violet: "text-violet-300 bg-violet-500/15 ring-violet-400/30",
  }[tone];
  return (
    <div className="surface-card rounded-lg p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="eyebrow">
          {label}
        </div>
        <div className={cn("flex h-6 w-6 items-center justify-center rounded-md ring-1", iconClass)}>
          {icon}
        </div>
      </div>
      <div className="ledger-num mt-2 text-[1.85rem] text-foreground">{value}</div>
      {subtitle && <div className="mt-1 text-[11px] text-muted-foreground">{subtitle}</div>}
      {progress !== undefined && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-navy-800/70">
          <div
            className={cn(
              "h-full rounded-full transition-all",
              progress >= 1 ? "bg-emerald-400" : "bg-amber-300/70",
            )}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

function ComparisonRow({
  label,
  value,
  avg,
  suffix,
}: {
  label: string;
  value: number;
  avg: number;
  suffix: string;
}) {
  const total = Math.max(value, avg, 1);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums text-foreground">
          {Math.round(value)}
          {suffix}
          <span className="ml-1 text-[10px] text-muted-foreground">
            avg {Math.round(avg)}{suffix}
          </span>
        </span>
      </div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-navy-800/70">
        <div
          className="absolute left-0 top-0 h-full rounded-full bg-emerald-400/70"
          style={{ width: `${(value / total) * 100}%` }}
        />
        <div
          className="absolute top-0 h-full w-px bg-gold-400/70"
          style={{ left: `${(avg / total) * 100}%` }}
          title={`Group average ${Math.round(avg)}${suffix}`}
        />
      </div>
    </div>
  );
}

function compareToAvg(value: number, avg: number, prefix: string, unit = ""): string {
  if (avg === 0) return prefix + " —";
  const delta = value - avg;
  const pct = (delta / avg) * 100;
  const sign = delta >= 0 ? "+" : "";
  return `${prefix} ${sign}${Math.round(Math.abs(pct))}% ${delta >= 0 ? "above" : "below"}${unit}`;
}

function formatMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
