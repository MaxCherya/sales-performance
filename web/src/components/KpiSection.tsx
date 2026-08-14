import { Phone, PhoneCall, TrendingUp, Users, Video } from "lucide-react";
import { KpiTile } from "./KpiTile";
import { AttendanceCoveragePill } from "./DataQualityBanner";
import type { GroupKpiResponse } from "@/lib/api";

// A KPI band — one section, six tiles, formal treatment. Used twice on the
// Dashboard: primary range on top, "Today so far" beneath when the primary
// range is not today.
export function KpiSection({
  title,
  data,
  isLive,
}: {
  title: string;
  data: GroupKpiResponse;
  isLive?: boolean;
}) {
  const t = data.totals;
  const memberCount = data.group.memberCount;
  const benchmarkTotal =
    data.meetingMinBenchmarkPerRep * Math.max(t.repsActive, 1);
  const meetingProgress = benchmarkTotal === 0 ? 0 : t.meetingMin / benchmarkTotal;

  return (
    <section>
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {isLive && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200 ring-1 ring-emerald-400/20">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Live
            </span>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground">
          {t.repsActive}/{memberCount} reps active
        </span>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile
          label="Calls"
          value={t.calls.toLocaleString()}
          icon={<Phone className="h-4 w-4" />}
          tone="primary"
          subtitle="External outbound"
        />
        <KpiTile
          label="Meetings"
          value={t.meetings.toLocaleString()}
          icon={<Video className="h-4 w-4" />}
          tone="info"
          subtitle={
            t.meetingsScheduled > t.meetings
              ? `Attended · ${t.meetingsScheduled - t.meetings} pending`
              : "Attended"
          }
          badge={<AttendanceCoveragePill dq={data.dataQuality} />}
        />
        <KpiTile
          label="Talk time"
          value={formatHM(t.callTalkSec / 60)}
          icon={<PhoneCall className="h-4 w-4" />}
          tone="primary"
          subtitle={
            t.calls > 0
              ? `Avg ${formatHM(t.callTalkSec / 60 / t.calls)} per call`
              : "—"
          }
        />
        <KpiTile
          label="Meeting time"
          value={formatHM(t.meetingMin)}
          icon={<Video className="h-4 w-4" />}
          tone="warning"
          subtitle={
            t.meetings > 0
              ? `Avg ${formatHM(t.meetingMin / t.meetings)} · target ${data.meetingMinBenchmarkPerRep}m/rep/day`
              : `Target ${data.meetingMinBenchmarkPerRep}m per rep per day`
          }
          progress={meetingProgress}
        />
        <KpiTile
          label="Connect rate"
          value={t.calls > 0 ? `${Math.round(t.connectRate * 100)}%` : "—"}
          icon={<TrendingUp className="h-4 w-4" />}
          tone="success"
          subtitle="Connected / attempted"
        />
        <KpiTile
          label="Reps active"
          value={`${t.repsActive}/${memberCount}`}
          icon={<Users className="h-4 w-4" />}
          subtitle="With at least one call or meeting"
        />
      </div>
    </section>
  );
}

function formatHM(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
