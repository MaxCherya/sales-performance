import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Calendar,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  useMeetingDetail,
  useMeetingTranscripts,
} from "@/hooks/use-meetings";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import { meetingTranscriptContentUrl } from "@/lib/api";
import type { MeetingAttendee, MeetingDetailResponse } from "@/lib/api";
import { formatClockTime, formatDateShort, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MeetingDetailModal({
  meetingId,
  onClose,
}: {
  meetingId: string | null;
  onClose: () => void;
}) {
  useBodyScrollLock(!!meetingId);
  useEffect(() => {
    if (!meetingId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [meetingId, onClose]);

  return (
    <AnimatePresence>
      {meetingId && <Inner meetingId={meetingId} onClose={onClose} />}
    </AnimatePresence>
  );
}

function Inner({
  meetingId,
  onClose,
}: {
  meetingId: string;
  onClose: () => void;
}) {
  const { data, isLoading, error } = useMeetingDetail(meetingId);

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
          className="surface-elevated relative w-full max-w-2xl overflow-hidden rounded-lg border border-border/70 shadow-2xl"
        >
          <div className="gold-rule" />
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
            <div className="eyebrow">
              Meeting detail
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-[80vh] overflow-y-auto p-5">
            {isLoading ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading…
              </div>
            ) : error || !data ? (
              <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                {error instanceof Error
                  ? error.message
                  : "This meeting isn't available. It may be older than the current sync window."}
              </div>
            ) : (
              <MeetingBody data={data} meetingId={meetingId} />
            )}
          </div>
        </div>
      </motion.div>
    </>
  );
}

function MeetingBody({
  data,
  meetingId,
}: {
  data: MeetingDetailResponse;
  meetingId: string;
}) {
  const m = data.meeting;
  const durationLabel =
    m.durationMinutes >= 60
      ? `${Math.floor(m.durationMinutes / 60)}h ${m.durationMinutes % 60}m`
      : `${m.durationMinutes}m`;

  const external = data.attendees.filter((a) => !a.isInternal);
  const internal = data.attendees.filter((a) => a.isInternal);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30">
          <Video className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-foreground">
            {m.subject || "Untitled Teams meeting"}
          </div>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {formatDateShort(m.startTime)}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatClockTime(m.startTime)}
            </span>
            <span>·</span>
            <span>{durationLabel}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3 w-3" />
              {m.attendeeCount} invited
            </span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Organized by <span className="text-foreground/85">{m.organizerUpn}</span>
          </div>
        </div>
      </div>

      {external.length > 0 && (
        <AttendeeSection title="External attendees" items={external} />
      )}
      {internal.length > 0 && (
        <AttendeeSection title="Internal attendees" items={internal} muted />
      )}

      <TranscriptPanel
        meetingId={meetingId}
        transcriptsEnabled={data.transcriptsEnabled}
        canFetch={m.hasJoinUrl}
        meetingStart={m.startTime}
        meetingEnd={m.endTime}
      />
    </div>
  );
}

function AttendeeSection({
  title,
  items,
  muted,
}: {
  title: string;
  items: MeetingAttendee[];
  muted?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border p-4",
        muted
          ? "border-border/70 bg-navy-900/50"
          : "border-sky-400/15 bg-sky-500/[0.04]",
      )}
    >
      <div
        className={cn(
          "mb-2 flex items-center gap-2 text-[0.68rem] uppercase tracking-[0.14em]",
          muted ? "text-muted-foreground" : "text-sky-200",
        )}
      >
        <Users className="h-3 w-3" />
        {title}
        <span className="rounded-md bg-navy-800/70 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted-foreground">
          {items.length}
        </span>
      </div>
      <ul className="space-y-1.5">
        {items.map((a, i) => (
          <li
            key={`${a.email ?? a.name ?? i}`}
            className="flex items-start justify-between gap-3 rounded-md bg-navy-900/50 px-2.5 py-1.5 text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium text-foreground">
                {a.name || a.email || "Unknown"}
              </div>
              {a.email && (
                <div className="truncate text-[11px] text-muted-foreground">
                  <Mail className="mr-1 inline h-3 w-3" />
                  {a.email}
                </div>
              )}
              {a.crm && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ring-1",
                      a.crm.kind === "contact"
                        ? "bg-emerald-500/10 text-emerald-200 ring-emerald-400/20"
                        : "bg-amber-500/10 text-amber-200 ring-amber-400/20",
                    )}
                  >
                    {a.crm.kind === "contact" ? "Dynamics contact" : "Dynamics lead"}
                  </span>
                  {a.crm.parentName && (
                    <span className="truncate text-[10px] text-muted-foreground">
                      {a.crm.parentName}
                    </span>
                  )}
                  {a.crm.dynamicsUrl && (
                    <a
                      href={a.crm.dynamicsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] text-sky-200 hover:text-sky-100"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Open
                    </a>
                  )}
                </div>
              )}
            </div>
            {a.type !== "required" && (
              <span className="flex-shrink-0 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {a.type}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TranscriptPanel({
  meetingId,
  transcriptsEnabled,
  canFetch,
  meetingStart,
  meetingEnd,
}: {
  meetingId: string;
  transcriptsEnabled: boolean;
  canFetch: boolean;
  meetingStart: string;
  meetingEnd: string;
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const q = useMeetingTranscripts(meetingId, open && transcriptsEnabled);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Graph returns transcripts scoped to the *series-level* onlineMeeting, not
  // to this specific occurrence. For a recurring meeting that's happened 6
  // times, all 6 sets of transcripts come back. Filter to the ones taken
  // within THIS occurrence's window (± 12h padding for late uploads).
  const startMs = new Date(meetingStart).getTime();
  const endMs = new Date(meetingEnd).getTime();
  const padMs = 12 * 60 * 60_000;
  const allTranscripts = q.data?.transcripts ?? [];
  const inWindow = allTranscripts.filter((t) => {
    const c = new Date(t.createdDateTime).getTime();
    return c >= startMs - padMs && c <= endMs + padMs;
  });
  const transcripts = showAll || inWindow.length === 0 ? allTranscripts : inWindow;

  // Fetch VTT content only when a transcript is picked.
  const contentUrl = selectedId
    ? meetingTranscriptContentUrl(meetingId, selectedId)
    : null;
  const [vtt, setVtt] = useState<string | null>(null);
  const [vttLoading, setVttLoading] = useState(false);
  const [vttError, setVttError] = useState<string | null>(null);
  useEffect(() => {
    if (!contentUrl) {
      setVtt(null);
      return;
    }
    let cancelled = false;
    setVttLoading(true);
    setVttError(null);
    fetch(contentUrl, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        if (!cancelled) setVtt(text);
      })
      .catch((err) => {
        if (!cancelled) setVttError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setVttLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [contentUrl]);

  const parsed = useMemo(() => (vtt ? parseVtt(vtt) : []), [vtt]);

  if (!transcriptsEnabled) {
    return (
      <div className="rounded-lg border border-border/70 bg-navy-900/50 p-4 text-xs text-muted-foreground">
        <div className="eyebrow mb-1 flex items-center gap-2">
          <FileText className="h-3 w-3" />
          Transcript
        </div>
        Transcripts are disabled on this server. Set{" "}
        <code className="rounded bg-black/40 px-1">MS_TRANSCRIPTS_ENABLED=true</code>{" "}
        and restart to enable, once your tenant admin has completed the Graph
        permission grant + Teams Application Access Policy.
      </div>
    );
  }

  if (!canFetch) {
    return (
      <div className="rounded-lg border border-border/70 bg-navy-900/50 p-4 text-xs text-muted-foreground">
        <div className="eyebrow mb-1 flex items-center gap-2">
          <FileText className="h-3 w-3" />
          Transcript
        </div>
        No Teams join URL on this event — transcripts are only available for
        actual Teams online meetings.
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-emerald-400/15 bg-emerald-500/[0.04] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[0.68rem] uppercase tracking-[0.14em] text-emerald-200">
          <FileText className="h-3 w-3" />
          Transcript
        </div>
        {!open ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/15"
          >
            Load transcripts
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setSelectedId(null);
              setVtt(null);
            }}
            className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            Collapse
          </button>
        )}
      </div>

      {!open ? (
        <div className="text-[11px] text-muted-foreground">
          Streamed on demand from Microsoft Graph — never stored on our servers.
        </div>
      ) : q.isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Looking up transcripts…
        </div>
      ) : q.error ? (
        <TranscriptError err={q.error} />
      ) : allTranscripts.length === 0 ? (
        <div className="text-[11px] text-muted-foreground">
          No transcript was captured for this meeting. Transcription must be
          enabled in the Teams meeting policy AND started during the meeting.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {transcripts.map((t, i) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] ring-1",
                  selectedId === t.id
                    ? "bg-emerald-500/20 text-emerald-100 ring-emerald-400/40"
                    : "bg-navy-800/60 text-muted-foreground ring-border/70 hover:text-foreground",
                )}
              >
                Take {i + 1}
                <span className="ml-1 text-[10px] text-muted-foreground/80">
                  {formatDateTime(t.createdDateTime)}
                </span>
              </button>
            ))}
            {!showAll && inWindow.length > 0 && allTranscripts.length > inWindow.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="rounded-md px-2 py-1 text-[10px] text-muted-foreground/80 hover:text-foreground"
              >
                Show {allTranscripts.length - inWindow.length} other take(s) from this series
              </button>
            )}
          </div>
          {inWindow.length === 0 && allTranscripts.length > 0 && (
            <div className="text-[10px] text-muted-foreground">
              No transcripts were captured during this specific occurrence —
              showing all takes from the recurring meeting series instead.
            </div>
          )}
          {selectedId && (
            <div className="rounded-md border border-border/70 bg-navy-950/70 p-3">
              {vttLoading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Streaming transcript…
                </div>
              ) : vttError ? (
                <div className="text-xs text-rose-200">{vttError}</div>
              ) : parsed.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  Transcript file is empty.
                </div>
              ) : (
                <ul className="max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
                  {parsed.map((cue, i) => (
                    <li key={i} className="grid grid-cols-[80px_1fr] gap-2">
                      <span className="tabular-nums text-[10px] text-muted-foreground">
                        {cue.startTime}
                      </span>
                      <span className="text-foreground/90">
                        {cue.speaker && (
                          <span className="mr-1 font-medium text-emerald-200">
                            {cue.speaker}:
                          </span>
                        )}
                        {cue.text}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TranscriptError({ err }: { err: unknown }) {
  const raw = err instanceof Error ? err.message : String(err);
  // Our API responds with distinct JSON error codes; the message body is like
  // `API 403: {"error":"policy_pending","hint":"..."}`. Extract just the
  // relevant bits so the modal doesn't dump raw JSON at the user.
  const codeMatch = /"error":"([^"]+)"/.exec(raw);
  const hintMatch = /"hint":"([^"]+)"/.exec(raw);
  const code = codeMatch?.[1];
  const hint = hintMatch?.[1];

  if (code === "policy_pending") {
    return (
      <div className="space-y-1 rounded-md border border-amber-400/20 bg-amber-500/[0.06] p-2 text-[11px] text-amber-100/90">
        <div className="font-medium text-amber-100">Waiting on Teams policy</div>
        <div>
          {hint ??
            "The Teams Application Access Policy hasn't been granted to this meeting's organizer yet."}
        </div>
      </div>
    );
  }
  if (code === "online_meeting_not_found") {
    return (
      <div className="space-y-1 rounded-md border border-border/70 bg-navy-800/60 p-2 text-[11px] text-muted-foreground">
        <div className="font-medium text-foreground/85">No Teams meeting record</div>
        <div>
          {hint ??
            "This calendar event has no matching Teams onlineMeeting — either wasn't held as a Teams meeting or was purged."}
        </div>
      </div>
    );
  }
  return (
    <div className="text-xs text-rose-200">
      {hint ?? raw}
    </div>
  );
}

interface VttCue {
  startTime: string;
  speaker: string | null;
  text: string;
}

// Minimal WebVTT parser tailored to Teams transcripts. Teams emits blocks
// like:
//   <voice name="John Doe">Hello there</voice>
// which we strip into a speaker + text pair. Anything unusual falls back to
// raw text so nothing is silently dropped.
function parseVtt(vtt: string): VttCue[] {
  const lines = vtt.split(/\r?\n/);
  const cues: VttCue[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const timeMatch = /(\d\d:\d\d:\d\d\.\d+)\s+-->\s+(\d\d:\d\d:\d\d\.\d+)/.exec(
      line,
    );
    if (!timeMatch) {
      i += 1;
      continue;
    }
    const startTime = timeMatch[1]!.replace(/\.\d+$/, "");
    i += 1;
    let textLines: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== "") {
      textLines.push(lines[i]!);
      i += 1;
    }
    const raw = textLines.join(" ").trim();
    if (!raw) continue;
    const voiceMatch = /^<v(?:\s+([^>]+))?>(.*?)<\/v>$/i.exec(raw);
    let speaker: string | null = null;
    let text = raw;
    if (voiceMatch) {
      speaker = voiceMatch[1]?.trim() ?? null;
      text = voiceMatch[2]!.trim();
    } else {
      const nameMatch = /^([^:]+):\s+(.*)$/.exec(raw);
      if (nameMatch && nameMatch[1]!.length <= 40) {
        speaker = nameMatch[1]!.trim();
        text = nameMatch[2]!.trim();
      }
    }
    cues.push({ startTime, speaker, text });
  }
  return cues;
}
