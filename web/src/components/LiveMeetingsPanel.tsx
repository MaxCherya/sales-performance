import { Radio, Users, Video } from "lucide-react";
import { useLiveMeetings } from "@/hooks/use-kpis";
import type { LiveMeeting } from "@/lib/api";
import { formatClockTime } from "@/lib/format";
import { cn } from "@/lib/utils";

// "Is anyone in a meeting right now?" panel. Polls every 30s.
// Live rows use a subtle gold-tinted edge (rather than emerald pop) to keep
// the panel visually in the same key as the rest of the letterhead.
export function LiveMeetingsPanel({ groupId }: { groupId: string }) {
  const { data, isLoading } = useLiveMeetings(groupId);
  const meetings = data?.liveMeetings ?? [];

  return (
    <section>
      <header className="mb-3 flex items-center gap-2">
        <Radio className="h-3.5 w-3.5 animate-pulse text-gold-400" />
        <h2 className="eyebrow">Live · in meetings now</h2>
        {!isLoading && (
          <span className="rounded-full border border-border/60 bg-navy-800/70 px-2 py-0.5 text-[0.65rem] tabular-nums text-foreground/80">
            {meetings.length}
          </span>
        )}
        <span className="ml-auto text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground/80">
          Refreshes every 30s
        </span>
      </header>

      {isLoading ? (
        <div className="surface-card rounded-md border border-border/60 p-4 text-xs text-muted-foreground">
          Checking…
        </div>
      ) : meetings.length === 0 ? (
        <div className="surface-card rounded-md border border-border/60 p-4 text-xs text-muted-foreground">
          Nobody's in a meeting right now.
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {meetings.map((m, i) => (
            <LiveRow key={`${m.startTime}-${i}`} m={m} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LiveRow({ m }: { m: LiveMeeting }) {
  const pct =
    m.durationMinutes === 0 ? 1 : Math.min(1, m.elapsedMin / m.durationMinutes);
  return (
    <li className="surface-card rounded-md border border-gold-500/25 p-3">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-sm border border-gold-500/40 bg-navy-900/70 text-gold-300">
          <Video className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-foreground">
            {m.subject || "Untitled meeting"}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.68rem] text-muted-foreground">
            <span className="tabular-nums">
              {formatClockTime(m.startTime)} → {formatClockTime(m.endTime)}
            </span>
            <span className="text-border">·</span>
            <span className="tabular-nums">
              {m.elapsedMin}m in, {m.remainingMin}m left
            </span>
            <span className="text-border">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3 w-3" />
              {m.attendeeCount}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {m.inMeeting.map((name) => (
              <span
                key={name}
                className="rounded-sm border border-gold-500/25 bg-navy-900/60 px-1.5 py-0.5 text-[0.65rem] font-medium text-gold-100"
              >
                {name}
              </span>
            ))}
          </div>
          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-navy-900/70">
            <div
              className={cn(
                "h-full bg-gold-500/70 transition-all",
                pct >= 0.9 && "bg-amber-400/80",
              )}
              style={{ width: `${pct * 100}%` }}
            />
          </div>
        </div>
      </div>
    </li>
  );
}
