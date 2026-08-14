import { useState } from "react";
import { Clock, FileText, Repeat, Users, Video } from "lucide-react";
import { useMeetings, groupMeetingsByDay } from "@/hooks/use-meetings";
import { MeetingDetailModal } from "@/components/MeetingDetailModal";
import { AttendeePreview } from "@/components/AttendeePreview";
import { formatClockTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TimeRange } from "@/lib/types";
import type { MeetingListItem } from "@/lib/api";

const RANGES: Array<{
  id: Extract<TimeRange, "today" | "yesterday" | "week" | "month" | "lastMonth">;
  label: string;
}> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "Last 30 days" },
  { id: "lastMonth", label: "Last month" },
];

export function MeetingsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("week");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading, error } = useMeetings({ range, limit: 500 });

  const groups = data ? groupMeetingsByDay(data.meetings) : [];
  const total = data?.meetings.length ?? 0;
  const totalMinutes =
    data?.meetings.reduce((s, m) => s + m.durationMinutes, 0) ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <div className="eyebrow">Meeting ledger</div>
          <h1 className="mt-2 font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
            Teams meetings
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Synced from Microsoft Graph · click a row for attendees & transcript
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-0.5 rounded-sm border border-border/70 bg-navy-800/60 p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={cn(
                "rounded-sm px-3 py-1.5 text-[0.78rem] font-medium transition-colors",
                range === r.id
                  ? "bg-navy-700/90 text-foreground shadow-[inset_0_-1px_0_0_oklch(0.78_0.095_82/0.70)]"
                  : "text-muted-foreground hover:bg-navy-800/70 hover:text-foreground",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi
          label="Meetings"
          value={String(total)}
          icon={<Video className="h-3.5 w-3.5" />}
        />
        <Kpi
          label="Total duration"
          value={formatTotal(totalMinutes)}
          icon={<Clock className="h-3.5 w-3.5" />}
        />
        <Kpi
          label="Avg / meeting"
          value={
            total > 0 ? formatTotal(Math.round(totalMinutes / total)) : "—"
          }
          icon={<Users className="h-3.5 w-3.5" />}
        />
      </div>

      {error ? (
        <div className="rounded-sm border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
          {error instanceof Error ? error.message : String(error)}
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : groups.length === 0 ? (
        <div className="surface-card rounded-md border border-dashed border-border/60 p-10 text-center text-sm text-muted-foreground">
          No Teams meetings in this range.
        </div>
      ) : (
        <div className="space-y-8">
          {groups.map((g) => (
            <section key={g.day}>
              <div className="mb-3 flex items-center gap-3">
                <div className="eyebrow">{g.label}</div>
                <span className="gold-rule flex-1" />
                <div className="text-[0.68rem] uppercase tracking-[0.16em] text-muted-foreground">
                  {g.items.length} entr{g.items.length === 1 ? "y" : "ies"}
                </div>
              </div>
              <ul className="space-y-1.5">
                {g.items.map((m) => (
                  <MeetingRow key={m.id} m={m} onOpen={() => setOpenId(m.id)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <MeetingDetailModal meetingId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function Kpi({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="surface-card rounded-lg border border-border/70 p-5">
      <div className="flex items-center justify-between">
        <div className="eyebrow flex items-center gap-1.5">
          <span className="text-gold-500/80">{icon}</span>
          {label}
        </div>
      </div>
      <div className="ledger-num mt-3 text-[1.85rem] text-foreground">
        {value}
      </div>
    </div>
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
        className="surface-card flex w-full items-start gap-3 rounded-sm border border-border/60 px-4 py-3 text-left transition-colors hover:border-gold-500/40"
      >
        <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-sm border border-border/60 bg-navy-900/70 text-gold-400/80">
          <Video className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {m.subject || "Untitled meeting"}
            </div>
            {m.occurrenceCount > 1 && (
              <span
                title={`Recurring series — ${m.occurrenceCount} occurrences in range`}
                className="inline-flex items-center gap-1 rounded-sm border border-border/60 bg-navy-800/70 px-1.5 py-0.5 text-[0.6rem] font-medium tabular-nums text-muted-foreground"
              >
                <Repeat className="h-3 w-3" />
                ×{m.occurrenceCount}
              </span>
            )}
            {m.hasJoinUrl && (
              <span
                title="Teams meeting — transcript may be available"
                className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/25 bg-emerald-950/40 px-1.5 py-0.5 text-[0.6rem] font-medium text-emerald-200"
              >
                <FileText className="h-3 w-3" />
                Transcript
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
            <span>{m.organizerUpn}</span>
            <span className="text-border">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" />
              {formatClockTime(m.startTime)}
            </span>
            <span className="text-border">·</span>
            <span className="tabular-nums">{dur}</span>
            <span className="text-border">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3 w-3" />
              {m.attendeeCount}
            </span>
          </div>
          <AttendeePreview
            attendees={m.attendees}
            organizerUpn={m.organizerUpn}
            max={4}
          />
        </div>
      </button>
    </li>
  );
}

function formatTotal(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
