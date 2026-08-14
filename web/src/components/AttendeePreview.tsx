import type { MeetingListAttendee } from "@/lib/api";

// Inline attendee chip strip for meeting rows. Shows up to `max` names +
// "+N more" chip if there are extras. Falls back to email when no name.
// Deliberately dumb — no CRM linkage here (the detail modal is for that);
// this is scannable "who was in the meeting" at-a-glance.
export function AttendeePreview({
  attendees,
  max = 3,
  organizerUpn,
}: {
  attendees: MeetingListAttendee[];
  max?: number;
  organizerUpn?: string;
}) {
  if (!attendees || attendees.length === 0) return null;

  // Prefer showing external attendees first (they're the ones worth surfacing
  // — internal reps repeat across every meeting). Fallback: preserve order.
  const orgDomain = organizerUpn?.split("@")[1] ?? null;
  const isExternal = (a: MeetingListAttendee) => {
    if (!orgDomain || !a.email) return true;
    return !a.email.toLowerCase().endsWith(`@${orgDomain.toLowerCase()}`);
  };
  const sorted = [...attendees].sort((a, b) => {
    const ax = isExternal(a) ? 0 : 1;
    const bx = isExternal(b) ? 0 : 1;
    return ax - bx;
  });

  const shown = sorted.slice(0, max);
  const overflow = attendees.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1 text-[10px]">
      {shown.map((a, i) => {
        const label = a.name?.trim() || a.email || "Unknown";
        const external = isExternal(a);
        return (
          <span
            key={`${a.email ?? label}-${i}`}
            title={a.email ?? undefined}
            className={
              external
                ? "rounded-md bg-sky-500/10 px-1.5 py-0.5 text-sky-200 ring-1 ring-sky-400/20"
                : "rounded-md bg-navy-800/60 px-1.5 py-0.5 text-muted-foreground ring-1 ring-border/70"
            }
          >
            {label}
          </span>
        );
      })}
      {overflow > 0 && (
        <span className="rounded-md bg-navy-800/60 px-1.5 py-0.5 text-muted-foreground">
          +{overflow} more
        </span>
      )}
    </div>
  );
}
