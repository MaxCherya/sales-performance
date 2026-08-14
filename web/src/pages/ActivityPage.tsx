import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Filter, Users, Video } from "lucide-react";
import { GroupSelector } from "@/components/GroupSelector";
import { LiveMeetingsPanel } from "@/components/LiveMeetingsPanel";
import { MeetingDetailModal } from "@/components/MeetingDetailModal";
import { useMeetings } from "@/hooks/use-meetings";
import { useUiStore } from "@/stores/ui-store";
import { formatClockTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ActivityPage() {
  const activeGroupId = useUiStore((s) => s.activeGroupId);
  const [filterKind, setFilterKind] = useState<"all" | "meetings">("all");
  const [openMeetingId, setOpenMeetingId] = useState<string | null>(null);
  const meetingsQ = useMeetings({ range: "today", limit: 200 });

  const items = useMemo(() => {
    const meetings = meetingsQ.data?.meetings ?? [];
    return meetings
      .slice()
      .sort((a, b) => (a.startTime > b.startTime ? -1 : 1))
      .map((m) => ({
        kind: "meeting" as const,
        id: m.id,
        time: m.startTime,
        endTime: m.endTime,
        subject: m.subject,
        organizerUpn: m.organizerUpn,
        attendeeCount: m.attendeeCount,
        durationMinutes: m.durationMinutes,
        hasJoinUrl: m.hasJoinUrl,
      }));
  }, [meetingsQ.data]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <div className="eyebrow">Live workspace</div>
          <h1 className="mt-2 font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
            Activity
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Everything the team is doing today, in real time
          </p>
        </div>
        <GroupSelector />
      </header>

      {!activeGroupId ? (
        <div className="surface-card rounded-lg border border-border/70 p-10 text-center text-sm text-muted-foreground">
          Select a group to see live activity.
          <div className="mt-5">
            <Link
              to="/groups"
              className="inline-flex items-center gap-1.5 rounded-sm border border-gold-500/30 bg-navy-800/70 px-4 py-2 text-xs font-medium text-foreground hover:border-gold-500/55 hover:bg-navy-700/80"
            >
              Manage groups
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section>
            <header className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="eyebrow">Today, in order</div>
                <h2 className="mt-1.5 font-display text-[1.35rem] font-normal tracking-tight text-foreground">
                  Timeline
                </h2>
              </div>
              <div className="flex items-center gap-0.5 rounded-sm border border-border/70 bg-navy-800/60 p-0.5">
                {[
                  { k: "all" as const, label: "All" },
                  { k: "meetings" as const, label: "Meetings" },
                ].map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setFilterKind(f.k)}
                    className={cn(
                      "rounded-sm px-2.5 py-1 text-[0.72rem] font-medium transition-colors",
                      filterKind === f.k
                        ? "bg-navy-700/90 text-foreground shadow-[inset_0_-1px_0_0_oklch(0.78_0.095_82/0.70)]"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
                <div className="pl-1 pr-0.5 text-muted-foreground">
                  <Filter className="h-3 w-3" />
                </div>
              </div>
            </header>

            {meetingsQ.isLoading ? (
              <div className="text-xs text-muted-foreground">Loading…</div>
            ) : items.length === 0 ? (
              <div className="surface-card rounded-md border border-dashed border-border/60 p-10 text-center text-sm text-muted-foreground">
                No activity yet today.
              </div>
            ) : (
              <ol className="relative space-y-2 border-l border-border/60 pl-6">
                {items.map((item) => (
                  <TimelineItem
                    key={item.id}
                    item={item}
                    onOpen={() => setOpenMeetingId(item.id)}
                  />
                ))}
              </ol>
            )}
          </section>
          <LiveMeetingsPanel groupId={activeGroupId} />
        </div>
      )}

      <MeetingDetailModal
        meetingId={openMeetingId}
        onClose={() => setOpenMeetingId(null)}
      />
    </div>
  );
}

function TimelineItem({
  item,
  onOpen,
}: {
  item: {
    id: string;
    time: string;
    endTime: string;
    subject: string | null;
    organizerUpn: string;
    attendeeCount: number;
    durationMinutes: number;
    hasJoinUrl: boolean;
  };
  onOpen: () => void;
}) {
  const now = Date.now();
  const started = new Date(item.time).getTime();
  const ended = new Date(item.endTime).getTime();
  const inProgress = started <= now && ended >= now;
  const isFuture = started > now;
  return (
    <li className="relative">
      <span
        className={cn(
          "absolute -left-[27px] top-2 h-2.5 w-2.5 rounded-full ring-4",
          inProgress
            ? "bg-gold-400 ring-gold-500/20"
            : isFuture
              ? "bg-muted-foreground/60 ring-navy-800/60"
              : "bg-sky-400/70 ring-navy-800/60",
        )}
      />
      <button
        type="button"
        onClick={onOpen}
        className="surface-card group block w-full rounded-sm border border-border/60 px-4 py-3 text-left transition-colors hover:border-gold-500/40"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Video className="h-3.5 w-3.5 text-gold-400/80" />
              <span className="truncate text-sm font-medium text-foreground">
                {item.subject || "Untitled meeting"}
              </span>
              {inProgress && (
                <span className="rounded-sm border border-gold-500/40 bg-gold-950/40 px-1.5 py-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-gold-200">
                  Live
                </span>
              )}
              {isFuture && (
                <span className="rounded-sm border border-border/60 bg-navy-800/70 px-1.5 py-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Upcoming
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
              <span>{item.organizerUpn}</span>
              <span className="text-border">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Users className="h-3 w-3" />
                {item.attendeeCount}
              </span>
            </div>
          </div>
          <div className="text-right text-[0.7rem] text-muted-foreground">
            <div className="ledger-num text-[0.95rem] text-foreground">
              {formatClockTime(item.time)}
            </div>
            <div className="tabular-nums">{item.durationMinutes}m</div>
          </div>
        </div>
      </button>
    </li>
  );
}
