import { useEffect, useMemo, useState, type JSX, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Phone,
  PhoneCall,
  TrendingUp,
  Trophy,
  Users,
  Video,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { GroupKpiResponse } from "@/lib/api";
import { cn } from "@/lib/utils";

interface TvKpisResponse {
  today: GroupKpiResponse;
  week: GroupKpiResponse;
  tokenName: string;
}

const SLIDE_MS = 15_000;

// Public TV display — no auth, scoped by token. Designed to run on a
// wall-mounted screen unattended, so the entire layout must fit within the
// viewport with NO scrolling ever. That means:
//   • Outer wrapper is `h-screen w-screen overflow-hidden fixed inset-0`.
//   • Every flex-1 child carries `min-h-0 overflow-hidden` so a big list
//     clips instead of pushing chrome off-screen.
//   • Font sizes and paddings are sized to fit a 1920×1080 TV comfortably;
//     they use rem so a 4K display gets everything ~2× and still fits.
export function TvDisplayPage() {
  const { token = "" } = useParams<{ token: string }>();
  const query = useQuery<TvKpisResponse>({
    queryKey: ["tv-kpis", token],
    queryFn: async () => {
      const res = await fetch(`/api/tv/kpis?token=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      return res.json();
    },
    refetchInterval: 20_000,
  });

  const slides = useMemo(
    () => (query.data ? buildSlides(query.data) : []),
    [query.data],
  );
  const [slideIdx, setSlideIdx] = useState(0);
  useEffect(() => {
    if (slides.length <= 1) return;
    const t = setInterval(
      () => setSlideIdx((i) => (i + 1) % slides.length),
      SLIDE_MS,
    );
    return () => clearInterval(t);
  }, [slides.length]);

  if (query.isLoading) {
    return (
      <TvChrome>
        <div className="font-display text-[2rem] text-muted-foreground">
          Loading…
        </div>
      </TvChrome>
    );
  }
  if (query.error || !query.data) {
    return (
      <TvChrome>
        <div className="font-display text-[2rem] text-rose-200">
          {query.error instanceof Error
            ? query.error.message
            : "Failed to load."}
        </div>
      </TvChrome>
    );
  }

  const active = slides[slideIdx];
  if (!active) return null;

  return (
    <TvChrome
      groupName={query.data.today.group.name}
      slideIndex={slideIdx}
      slideCount={slides.length}
      updatedAt={query.data.today.windowEnd}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={active.key}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="flex h-full min-h-0 w-full flex-col overflow-hidden"
        >
          {active.render}
        </motion.div>
      </AnimatePresence>
    </TvChrome>
  );
}

interface Slide {
  key: string;
  render: JSX.Element;
}

function buildSlides(data: TvKpisResponse): Slide[] {
  return [
    { key: "leaderboard", render: <LeaderboardSlide data={data.today} /> },
    {
      key: "today",
      render: <TotalsSlide title="Today so far" data={data.today} live />,
    },
    { key: "week", render: <TotalsSlide title="Week so far" data={data.week} /> },
  ];
}

function TvChrome({
  children,
  groupName,
  slideIndex,
  slideCount,
  updatedAt,
}: {
  children: ReactNode;
  groupName?: string;
  slideIndex?: number;
  slideCount?: number;
  updatedAt?: string;
}) {
  return (
    // fixed inset-0 pins the display to the viewport regardless of any
    // ancestor styles (body padding, etc.). overflow-hidden means nothing
    // inside can ever produce scrollbars on a passive TV.
    <div className="fixed inset-0 flex h-screen w-screen flex-col overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-950 text-foreground">
      <header className="flex flex-shrink-0 items-center gap-4 border-b border-gold-500/25 px-10 pb-4 pt-6">
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg border border-gold-500/40 bg-navy-900/60 text-gold-300">
          <Phone className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="eyebrow">Sales Performance</div>
          <div className="truncate font-display text-[2.25rem] font-normal leading-tight tracking-tight text-foreground">
            {groupName ?? "TV Display"}
          </div>
        </div>
        <div className="ml-auto flex flex-shrink-0 items-center gap-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-gold-500/40 bg-gold-950/40 px-3 py-1 text-xs font-medium uppercase tracking-[0.14em] text-gold-200">
            <span className="h-2 w-2 animate-pulse rounded-full bg-gold-400" />
            live
          </div>
          {updatedAt && (
            <div className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Updated{" "}
              {new Date(updatedAt).toLocaleTimeString("en-GB", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          )}
        </div>
      </header>
      {/* min-h-0 + overflow-hidden is the critical pair: without min-h-0 a
       * flex child inherits its content's intrinsic size and blows past the
       * viewport instead of clipping. */}
      <main className="flex min-h-0 flex-1 items-stretch overflow-hidden px-10 py-6">
        {children}
      </main>
      {slideCount && slideCount > 1 && (
        <footer className="flex flex-shrink-0 items-center justify-center gap-2 pb-4">
          {Array.from({ length: slideCount }).map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === slideIndex ? "w-10 bg-gold-400" : "w-2 bg-border/70",
              )}
            />
          ))}
        </footer>
      )}
    </div>
  );
}

// ─── slides ──────────────────────────────────────────────────────────────────

function LeaderboardSlide({ data }: { data: GroupKpiResponse }) {
  // 8 rows fit comfortably at 1080p; we cap here so the list can never
  // overflow the chrome even for very large teams.
  const top = data.leaderboard.slice(0, 8);
  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="mb-5 flex flex-shrink-0 items-center gap-3">
        <Trophy className="h-7 w-7 text-gold-400" />
        <h2 className="font-display text-[2.25rem] font-normal tracking-tight text-foreground">
          Today's leaderboard
        </h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
        {top.length === 0 ? (
          <EmptyBig msg="No members in this group yet." />
        ) : (
          top.map((r, i) => (
            <div
              key={r.extId}
              className={cn(
                "surface-card grid min-h-0 flex-1 basis-0 grid-cols-[52px_1fr_110px_110px_110px_150px_110px] items-center gap-4 overflow-hidden rounded-lg border border-border/70 px-5",
                i === 0 && "border-gold-500/40 bg-gold-950/40",
              )}
            >
              <div
                className={cn(
                  "ledger-num text-[2rem]",
                  i === 0 ? "text-gold-300" : "text-muted-foreground",
                )}
              >
                {i + 1}
              </div>
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-gold-500/40 bg-navy-800/70 text-sm font-semibold text-gold-200">
                  {r.initials}
                </div>
                <div className="truncate font-display text-[1.5rem] font-normal tracking-tight">
                  {r.name}
                </div>
              </div>
              <StatCell
                icon={<Phone className="h-3.5 w-3.5" />}
                value={r.calls.toString()}
                label="calls"
              />
              <StatCell
                icon={<Video className="h-3.5 w-3.5" />}
                value={r.meetings.toString()}
                label="meetings"
              />
              <StatCell
                icon={<PhoneCall className="h-3.5 w-3.5" />}
                value={formatMin(r.callTalkSec / 60)}
                label="talk"
              />
              <StatCell
                icon={<Video className="h-3.5 w-3.5" />}
                value={`${formatMin(r.meetingMin)} / ${data.meetingMinBenchmarkPerRep}m`}
                label="meeting"
              />
              <StatCell
                icon={<TrendingUp className="h-3.5 w-3.5" />}
                value={r.calls > 0 ? `${Math.round(r.connectRate * 100)}%` : "—"}
                label="connect"
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function TotalsSlide({
  title,
  data,
  live,
}: {
  title: string;
  data: GroupKpiResponse;
  live?: boolean;
}) {
  const t = data.totals;
  const memberCount = data.group.memberCount;
  const bench = data.meetingMinBenchmarkPerRep * Math.max(t.repsActive, 1);
  const meetingPct = bench > 0 ? Math.min(1, t.meetingMin / bench) : 0;
  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="mb-5 flex flex-shrink-0 items-center gap-3">
        <h2 className="font-display text-[2.25rem] font-normal tracking-tight text-foreground">
          {title}
        </h2>
        {live && (
          <span className="inline-flex items-center gap-2 rounded-full border border-gold-500/40 bg-gold-950/40 px-3 py-1 text-xs font-medium uppercase tracking-[0.14em] text-gold-200">
            live
          </span>
        )}
      </div>
      {/* 2 rows × 3 cols on TV. auto-rows-fr keeps every tile the same
       * height and lets them fill the remaining vertical space, so the grid
       * scales with the viewport rather than the content. */}
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-4 overflow-hidden md:grid-cols-3 md:grid-rows-2">
        <BigTile
          label="Calls"
          value={t.calls.toLocaleString()}
          sub="External outbound"
          icon={<Phone />}
        />
        <BigTile
          label="Meetings"
          value={t.meetings.toLocaleString()}
          sub="Attended"
          icon={<Video />}
        />
        <BigTile
          label="Talk time"
          value={formatMin(t.callTalkSec / 60)}
          sub={
            t.calls > 0
              ? `avg ${formatMin(t.callTalkSec / 60 / t.calls)} / call`
              : ""
          }
          icon={<PhoneCall />}
        />
        <BigTile
          label="Meeting time"
          value={formatMin(t.meetingMin)}
          sub={`Target ${data.meetingMinBenchmarkPerRep}m / rep / day`}
          progress={meetingPct}
          icon={<Video />}
        />
        <BigTile
          label="Connect rate"
          value={`${Math.round(t.connectRate * 100)}%`}
          sub="Connected / attempted"
          icon={<TrendingUp />}
        />
        <BigTile
          label="Reps active"
          value={`${t.repsActive} / ${memberCount}`}
          sub="≥1 call or meeting"
          icon={<Users />}
        />
      </div>
    </div>
  );
}

function BigTile({
  label,
  value,
  sub,
  icon,
  progress,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: ReactNode;
  progress?: number;
}) {
  return (
    // min-h-0 + overflow-hidden = tile can shrink with the grid instead of
    // pushing the layout past the viewport.
    <div className="surface-card flex min-h-0 flex-col justify-between overflow-hidden rounded-lg border border-border/70 p-6">
      <div className="flex flex-shrink-0 items-center justify-between gap-2">
        <div className="eyebrow truncate">{label}</div>
        {icon && <div className="flex-shrink-0 text-gold-400/70">{icon}</div>}
      </div>
      <div className="gold-rule my-3 flex-shrink-0" />
      <div className="display-num truncate text-[clamp(2.5rem,6.5vh,4rem)] leading-none">
        {value}
      </div>
      {sub && (
        <div className="mt-2 truncate text-sm text-muted-foreground">{sub}</div>
      )}
      {progress !== undefined && (
        <div className="mt-3 h-1.5 w-full flex-shrink-0 overflow-hidden rounded-full bg-navy-800/70">
          <div
            className={cn(
              "h-full rounded-full transition-all",
              progress >= 1 ? "bg-gold-400" : "bg-amber-300",
            )}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

function StatCell({
  icon,
  value,
  label,
}: {
  icon: ReactNode;
  value: string;
  label: string;
}) {
  return (
    <div className="min-w-0">
      <div className="eyebrow flex items-center gap-1.5 truncate">
        {icon}
        {label}
      </div>
      <div className="ledger-num mt-0.5 truncate text-[1.6rem]">{value}</div>
    </div>
  );
}

function EmptyBig({ msg }: { msg: string }) {
  return (
    <div className="flex flex-1 items-center justify-center font-display text-[2rem] text-muted-foreground">
      {msg}
    </div>
  );
}

function formatMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
