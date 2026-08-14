import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, FileText, Users, Video } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMeetings, groupMeetingsByDay } from "@/hooks/use-meetings";
import { MeetingDetailModal } from "./MeetingDetailModal";
import { AttendeePreview } from "./AttendeePreview";
import { formatClockTime } from "@/lib/format";
import type { MeetingListItem } from "@/lib/api";

// Recent Teams meetings across the org, grouped by day. Meetings-first: each
// row is one meeting with its attendees inline. Click a row → detail modal
// with transcript + full CRM linkage.
export function TeamMeetingActivity() {
  const { data, isLoading, error } = useMeetings({ range: "week", limit: 60 });
  const [openMeetingId, setOpenMeetingId] = useState<string | null>(null);
  const groups = data ? groupMeetingsByDay(data.meetings) : [];

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Video className="h-4 w-4 text-sky-300" />
          <CardTitle>Teams meetings · last 7 days</CardTitle>
          {data && (
            <span className="ml-2 rounded-md bg-navy-800/60 px-1.5 py-0.5 text-[11px] text-muted-foreground">
              {data.meetings.length}
            </span>
          )}
          <Link
            to="/meetings"
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
          >
            All meetings
            <ArrowRight className="h-3 w-3" />
          </Link>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-xs text-muted-foreground">Loading…</div>
          ) : error ? (
            <div className="text-xs text-rose-200">
              {error instanceof Error ? error.message : "Failed to load meetings."}
            </div>
          ) : !data || data.meetings.length === 0 ? (
            <div className="text-xs text-muted-foreground">
              No Teams meetings in the last 7 days.
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.day}>
                  <div className="eyebrow mb-1.5">
                    {g.label} · {g.items.length}
                  </div>
                  <ul className="space-y-1.5">
                    {g.items.slice(0, 20).map((m) => (
                      <MeetingRow
                        key={m.id}
                        m={m}
                        onOpen={() => setOpenMeetingId(m.id)}
                      />
                    ))}
                    {g.items.length > 20 && (
                      <li className="pl-2 text-[11px] text-muted-foreground">
                        + {g.items.length - 20} more that day —{" "}
                        <Link to="/meetings" className="underline">
                          open Meetings page
                        </Link>
                      </li>
                    )}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <MeetingDetailModal
        meetingId={openMeetingId}
        onClose={() => setOpenMeetingId(null)}
      />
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
  const dur =
    m.durationMinutes >= 60
      ? `${Math.floor(m.durationMinutes / 60)}h ${m.durationMinutes % 60}m`
      : `${m.durationMinutes}m`;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start gap-3 rounded-lg border border-border/70 bg-navy-900/50 px-3 py-2 text-left hover:border-border/70 hover:bg-navy-800/60"
      >
        <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30">
          <Video className="h-3 w-3" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {m.subject || "Untitled meeting"}
            </div>
            {m.hasJoinUrl && (
              <FileText
                className="h-3 w-3 flex-shrink-0 text-emerald-300/80"
                aria-label="Teams meeting — transcript may be available"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <span>{m.organizerUpn}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatClockTime(m.startTime)}
            </span>
            <span>·</span>
            <span>{dur}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3 w-3" />
              {m.attendeeCount}
            </span>
          </div>
          <AttendeePreview attendees={m.attendees} organizerUpn={m.organizerUpn} max={4} />
        </div>
      </button>
    </li>
  );
}
