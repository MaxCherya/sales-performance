import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { KpiDataQuality } from "@/lib/api";
import { cn } from "@/lib/utils";

// Data-quality banner — appears only when there's something to warn about.
// Never a green "everything ok" banner; silence = health.
export function DataQualityBanner({ dq }: { dq: KpiDataQuality }) {
  if (!dq.rcTokenValid) {
    return (
      <Banner
        tone="rose"
        icon={<AlertTriangle className="h-4 w-4" />}
        title="RingCentral integration failing"
        detail="Call, talk-time, and connect-rate KPIs will be zero until the RC token is refreshed. Check Integrations."
      />
    );
  }
  const ageMs = dq.rcCallCacheAgeMs;
  const veryStale = ageMs !== null && ageMs > 10 * 60_000;
  const noData = ageMs === null && dq.rcRawCallsCount === 0;
  if (veryStale || noData) {
    return (
      <Banner
        tone="amber"
        icon={<AlertTriangle className="h-4 w-4" />}
        title={
          noData
            ? "RingCentral call data not loaded yet"
            : `RingCentral cache is ${formatAge(ageMs!)} old`
        }
        detail={
          noData
            ? "First poll pending — call KPIs will populate within a minute."
            : "RC may be rate-limiting us (dev + prod hitting the same JWT). Numbers below are last-known."
        }
      />
    );
  }
  if (dq.meetingsTotal > 0 && dq.attendanceCoveragePct < 0.99) {
    const pct = Math.round(dq.attendanceCoveragePct * 100);
    return (
      <Banner
        tone="sky"
        icon={<Info className="h-4 w-4" />}
        title={`Attendance data ${pct}% covered`}
        detail={`${dq.meetingsWithAttendance} of ${dq.meetingsTotal} meetings use real Teams attendance; the rest use scheduled time as a fallback while attendance sync catches up.`}
      />
    );
  }
  return null;
}

function Banner({
  tone,
  icon,
  title,
  detail,
}: {
  tone: "rose" | "amber" | "sky" | "emerald";
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  const styles = {
    rose: "border-rose-500/30 bg-rose-950/40 text-rose-100",
    amber: "border-amber-500/30 bg-amber-950/40 text-amber-100",
    sky: "border-sky-500/25 bg-sky-950/40 text-sky-100",
    emerald: "border-emerald-500/25 bg-emerald-950/40 text-emerald-100",
  }[tone];
  const iconTone = {
    rose: "text-rose-300",
    amber: "text-amber-300",
    sky: "text-sky-300",
    emerald: "text-emerald-300",
  }[tone];
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-sm border px-4 py-3",
        styles,
      )}
    >
      <span className={cn("mt-0.5 flex-shrink-0", iconTone)}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] opacity-80">
          Notice
        </div>
        <div className="mt-0.5 text-sm font-semibold">{title}</div>
        <div className="mt-0.5 text-xs opacity-80">{detail}</div>
      </div>
    </div>
  );
}

function formatAge(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  return `${hr}h`;
}

// Small pill for the meetings tile subtitle.
export function AttendanceCoveragePill({ dq }: { dq: KpiDataQuality }) {
  if (dq.meetingsTotal === 0) return null;
  const pct = Math.round(dq.attendanceCoveragePct * 100);
  const full = pct >= 99;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[0.6rem] font-medium tabular-nums",
        full
          ? "border-emerald-500/25 bg-emerald-950/50 text-emerald-200"
          : "border-sky-500/25 bg-sky-950/40 text-sky-200",
      )}
      title={
        full
          ? "Every counted meeting has real Teams attendance data"
          : `${dq.meetingsWithAttendance}/${dq.meetingsTotal} meetings use real attendance; the rest use scheduled time`
      }
    >
      {full ? (
        <CheckCircle2 className="h-2.5 w-2.5" />
      ) : (
        <Info className="h-2.5 w-2.5" />
      )}
      {pct}% real
    </span>
  );
}
