import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  Building2,
  ExternalLink,
  Headphones,
  History,
  Loader2,
  Mail,
  Phone,
  PhoneMissed,
  TrendingUp,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  fetchCallDetail,
  recordingUrl,
  type CallCrmDetail,
  type CallDetail,
  type RecentCallEntry,
} from "@/lib/api";
import { formatRelativeTime } from "@/lib/format";
import { formatClockTime, formatDuration, formatPhone } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

export function CallDetailModal({
  callId,
  onClose,
}: {
  callId: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!callId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [callId, onClose]);

  return (
    <AnimatePresence>
      {callId && <Inner callId={callId} onClose={onClose} />}
    </AnimatePresence>
  );
}

function Inner({ callId, onClose }: { callId: string; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["call", callId],
    queryFn: () => fetchCallDetail(callId),
    retry: false,
  });
  const call = data?.call;
  const crm = data?.crm ?? null;
  const recentCalls = data?.recentCalls ?? [];

  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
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
          className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-card/95 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <div className="text-sm font-semibold text-foreground">Call detail</div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-white/5 hover:text-foreground"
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
            ) : error || !call ? (
              <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                {error instanceof Error
                  ? error.message
                  : "This call detail isn't cached. It may be older than the current window."}
              </div>
            ) : (
              <CallBody call={call} crm={crm} recentCalls={recentCalls} />
            )}
          </div>
        </div>
      </motion.div>
    </>
  );
}

function CallBody({
  call,
  crm,
  recentCalls,
}: {
  call: CallDetail;
  crm: CallCrmDetail | null;
  recentCalls: RecentCallEntry[];
}) {
  const isMissed =
    call.direction === "Inbound" &&
    call.duration === 0 &&
    /miss|voicemail|abandon|declined|no answer/i.test(call.result);

  const counterparty =
    call.direction === "Outbound"
      ? call.to ?? {}
      : call.from ?? {};

  const recordings: Array<{ id: string; legIndex?: number }> = [];
  if (call.recording?.id) recordings.push({ id: call.recording.id });
  if (call.legs) {
    call.legs.forEach((leg, idx) => {
      if (leg.recording?.id) {
        recordings.push({ id: leg.recording.id, legIndex: idx });
      }
    });
  }
  // De-dupe by id
  const uniqueRecordings = Array.from(
    new Map(recordings.map((r) => [r.id, r])).values(),
  );

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <div
          className={cn(
            "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ring-1",
            isMissed
              ? "bg-rose-500/15 text-rose-300 ring-rose-400/30"
              : call.direction === "Outbound"
                ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
                : "bg-violet-500/15 text-violet-300 ring-violet-400/30",
          )}
        >
          {isMissed ? (
            <PhoneMissed className="h-5 w-5" />
          ) : call.direction === "Outbound" ? (
            <ArrowUpRight className="h-5 w-5" />
          ) : (
            <ArrowDownLeft className="h-5 w-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-foreground">
            {counterparty.name || formatPhone(counterparty.phoneNumber ?? "") || "Unknown"}
          </div>
          {counterparty.phoneNumber && (
            <div className="text-xs text-muted-foreground">
              {formatPhone(counterparty.phoneNumber)}
            </div>
          )}
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span>{call.direction}</span>
            <span>·</span>
            <span>{formatClockTime(call.startTime)}</span>
            <span>·</span>
            <span>
              {call.duration > 0 ? formatDuration(call.duration) : call.result}
            </span>
          </div>
        </div>
      </div>

      {crm && <CrmPanel crm={crm} />}

      {recentCalls.length > 0 && <RecentCallsPanel calls={recentCalls} />}

      {uniqueRecordings.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.04] p-4">
          <div className="text-xs font-semibold text-emerald-200">
            Recording{uniqueRecordings.length > 1 ? "s" : ""}
          </div>
          {uniqueRecordings.map((r, i) => (
            <div key={r.id}>
              {uniqueRecordings.length > 1 && (
                <div className="mb-1 text-[11px] text-muted-foreground">
                  Leg {r.legIndex !== undefined ? r.legIndex + 1 : i + 1}
                </div>
              )}
              <audio
                controls
                preload="metadata"
                src={recordingUrl(r.id)}
                className="w-full"
              />
            </div>
          ))}
          <div className="text-[11px] text-muted-foreground">
            Streamed through your workspace — RingCentral never sees the
            listener.
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3 text-xs text-muted-foreground">
          No recording available for this call. RingCentral only stores audio
          when call recording is enabled on the rep's extension at the time of
          the call.
        </div>
      )}

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Call legs
        </div>
        <div className="space-y-2">
          {(call.legs && call.legs.length > 0 ? call.legs : [
            {
              startTime: call.startTime,
              duration: call.duration,
              direction: call.direction,
              result: call.result,
              from: call.from,
              to: call.to,
            } as NonNullable<CallDetail["legs"]>[number],
          ]).map((leg, i) => (
            <LegRow key={i} leg={leg} index={i} />
          ))}
        </div>
      </div>

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer hover:text-foreground">
          Raw record
        </summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-md bg-black/40 p-3 font-mono text-[11px]">
          {JSON.stringify(call, null, 2)}
        </pre>
      </details>
    </div>
  );
}

function CrmPanel({ crm }: { crm: CallCrmDetail }) {
  const currency = useCurrency();
  const Icon = crm.type === "account" ? Building2 : UserIcon;
  return (
    <div className="rounded-xl border border-sky-400/15 bg-sky-500/[0.04] p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-200">
        <Icon className="h-3 w-3" />
        Linked CRM {crm.type === "account" ? "account" : "contact"}
        <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-sky-200 ring-1 ring-sky-400/20">
          Dynamics
        </span>
      </div>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">
            {crm.name ?? "Unnamed record"}
          </div>
          {crm.parentName && (
            <div className="truncate text-xs text-muted-foreground">
              <Building2 className="mr-1 inline h-3 w-3" />
              {crm.parentName}
            </div>
          )}
          {(crm.email || crm.phones.length > 0) && (
            <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
              {crm.email && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-muted-foreground">
                  <Mail className="h-3 w-3" />
                  {crm.email}
                </span>
              )}
              {crm.phones.slice(0, 3).map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-muted-foreground"
                >
                  <Phone className="h-3 w-3" />
                  {formatPhone(p)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/5 pt-3 text-xs">
        <Stat
          icon={<Activity className="h-3 w-3 text-emerald-300" />}
          label="Touches · 90d"
          value={crm.recentActivities.toString()}
        />
        <Stat
          icon={<Briefcase className="h-3 w-3 text-amber-300" />}
          label="Open opps"
          value={crm.openOpportunities.toString()}
        />
        <Stat
          icon={<TrendingUp className="h-3 w-3 text-violet-300" />}
          label="Open pipeline"
          value={
            crm.openPipelineValue > 0
              ? formatMoney(crm.openPipelineValue, currency, { compact: true })
              : "—"
          }
        />
      </div>
      {crm.dynamicsUrl && (
        <a
          href={crm.dynamicsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/15"
        >
          <ExternalLink className="h-3 w-3" />
          Open in Dynamics
        </a>
      )}
    </div>
  );
}

function RecentCallsPanel({ calls }: { calls: RecentCallEntry[] }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <History className="h-3 w-3 text-amber-300" />
        Recent calls with this number
        <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted-foreground">
          last {calls.length}
        </span>
      </div>
      <ul className="space-y-1">
        {calls.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-3 rounded-md bg-white/[0.02] px-2.5 py-1.5 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] ring-1",
                  c.direction === "Outbound"
                    ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
                    : c.durationSec === 0
                      ? "bg-rose-500/15 text-rose-300 ring-rose-400/30"
                      : "bg-violet-500/15 text-violet-300 ring-violet-400/30",
                )}
              >
                {c.direction === "Outbound" ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : c.durationSec === 0 ? (
                  <PhoneMissed className="h-3 w-3" />
                ) : (
                  <ArrowDownLeft className="h-3 w-3" />
                )}
              </span>
              <span className="truncate text-foreground/85">
                {c.repName ?? "—"}
              </span>
              {c.hasRecording && (
                <span
                  className="inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded text-violet-300"
                  title="Recording available"
                >
                  <Headphones className="h-3 w-3" />
                </span>
              )}
            </div>
            <div className="flex flex-shrink-0 items-center gap-2 text-muted-foreground">
              <span>
                {c.durationSec > 0
                  ? `${Math.round(c.durationSec / 60)}m ${c.durationSec % 60}s`
                  : c.result}
              </span>
              <span className="text-muted-foreground/50">·</span>
              <span>{formatRelativeTime(c.startTime)}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md bg-white/[0.03] px-2 py-1.5">
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 font-semibold tabular-nums text-foreground">{value}</div>
    </div>
  );
}

function LegRow({
  leg,
  index,
}: {
  leg: NonNullable<CallDetail["legs"]>[number];
  index: number;
}) {
  return (
    <div className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px]">
            #{index + 1}
          </span>
          <span className="font-medium text-foreground">{leg.direction}</span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">{leg.result}</span>
        </div>
        <span className="font-semibold tabular-nums text-foreground">
          {leg.duration > 0 ? formatDuration(leg.duration) : "—"}
        </span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-2 text-[11px]">
        <PartyChip
          label="From"
          icon={<Phone className="h-3 w-3" />}
          name={leg.from?.name}
          phone={leg.from?.phoneNumber}
          ext={leg.from?.extensionNumber}
        />
        <PartyChip
          label="To"
          icon={<Phone className="h-3 w-3" />}
          name={leg.to?.name}
          phone={leg.to?.phoneNumber}
          ext={leg.to?.extensionNumber}
        />
      </div>
    </div>
  );
}

function PartyChip({
  label,
  icon,
  name,
  phone,
  ext,
}: {
  label: string;
  icon: React.ReactNode;
  name?: string;
  phone?: string;
  ext?: string;
}) {
  const display = name || (phone ? formatPhone(phone) : ext ? `Ext ${ext}` : "—");
  return (
    <div className="rounded-md bg-white/[0.03] px-2 py-1.5">
      <div className="flex items-center gap-1 text-muted-foreground">
        {icon}
        <span className="uppercase tracking-wider">{label}</span>
      </div>
      <div className="mt-0.5 truncate font-medium text-foreground">{display}</div>
    </div>
  );
}
