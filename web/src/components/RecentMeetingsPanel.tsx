import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, FileText, Users, Video } from "lucide-react";
import { useMeetings } from "@/hooks/use-meetings";
import { MeetingDetailModal } from "./MeetingDetailModal";
import { AttendeePreview } from "./AttendeePreview";
import { formatClockTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MeetingListItem } from "@/lib/api";

export function RecentMeetingsPanel() {
  const { data, isLoading, error } = useMeetings({ range: "today", limit: 25 });
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <section className="surface-card rounded-lg border border-border/70 p-5">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-border/60 bg-navy-900/70 text-gold-400/80">
              <Video className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-[0.85rem] font-semibold text-foreground">
                Teams meetings today
              </div>
              <div className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground">
                Click a row for attendees + transcript
              </div>
            </div>
          </div>
          <Link
            to="/meetings"
            className="inline-flex items-center gap-1 rounded-sm border border-transparent px-2 py-1 text-[0.72rem] uppercase tracking-[0.14em] text-muted-foreground hover:border-gold-500/30 hover:text-foreground"
          >
            All meetings
            <ArrowRight className="h-3 w-3" />
          </Link>
        </header>

        {error ? (
          <div className="rounded-sm border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
            {error instanceof Error ? error.message : String(error)}
          </div>
        ) : isLoading ? (
          <div className="text-xs text-muted-foreground">Loading…</div>
        ) : !data || data.meetings.length === 0 ? (
          <div className="rounded-sm border border-border/50 bg-navy-900/50 px-3 py-4 text-center text-xs text-muted-foreground">
            No Teams meetings today yet.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {data.meetings.slice(0, 8).map((m) => (
              <MeetingRow key={m.id} m={m} onOpen={() => setOpenId(m.id)} />
            ))}
          </ul>
        )}
      </section>

      <MeetingDetailModal meetingId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

function MeetingRow({
  m,
  onOpen,
}: {
  m: MeetingListItem;
  onOpen: () => void;
}) {
  const durationLabel =
    m.durationMinutes >= 60
      ? `${Math.floor(m.durationMinutes / 60)}h ${m.durationMinutes % 60}m`
      : `${m.durationMinutes}m`;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full items-start gap-3 rounded-sm border border-border/50 bg-navy-900/50 px-3 py-2 text-left transition-colors",
          "hover:border-gold-500/40 hover:bg-navy-800/60",
        )}
      >
        <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-sm border border-border/60 bg-navy-900/70 text-gold-400/80">
          <Video className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {m.subject || "Untitled meeting"}
            </div>
            {m.hasJoinUrl && (
              <FileText className="h-3 w-3 flex-shrink-0 text-emerald-300/80" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[0.68rem] text-muted-foreground">
            <span>{m.organizerUpn}</span>
            <span className="text-border">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" />
              {formatClockTime(m.startTime)}
            </span>
            <span className="text-border">·</span>
            <span className="tabular-nums">{durationLabel}</span>
            <span className="text-border">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3 w-3" />
              {m.attendeeCount}
            </span>
          </div>
          <AttendeePreview
            attendees={m.attendees}
            organizerUpn={m.organizerUpn}
            max={3}
          />
        </div>
      </button>
    </li>
  );
}
