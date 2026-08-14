import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Small info-icon that opens a tooltip explaining a metric. The text source is
 * the central METRIC_HELP map below — keep every metric definition in one place
 * so the dashboard stays self-documenting and the explanations don't drift
 * across components.
 */
export function MetricInfo({
  metricKey,
  className,
}: {
  metricKey: MetricKey;
  className?: string;
}) {
  const help = METRIC_HELP[metricKey] as {
    title: string;
    body: string;
    source?: string;
    caveat?: string;
  };
  if (!help) return null;
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(e) => {
            // Prevent the click from filtering / selecting a rep card.
            e.stopPropagation();
            e.preventDefault();
          }}
          className={cn(
            "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-muted-foreground/60 hover:text-foreground transition-colors",
            className,
          )}
          aria-label={`What is ${help.title}?`}
        >
          <Info className="h-3 w-3" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-xs">
        <div className="font-semibold text-foreground">{help.title}</div>
        <div className="mt-1 text-muted-foreground">{help.body}</div>
        {help.source && (
          <div className="mt-2 border-t border-border/70 pt-1.5 text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground/70">
            Source: {help.source}
          </div>
        )}
        {help.caveat && (
          <div className="mt-1.5 rounded border-l-2 border-amber-400/40 bg-amber-500/[0.06] px-2 py-1 text-[11px] text-amber-200/90">
            {help.caveat}
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export type MetricKey = keyof typeof METRIC_HELP;

export const METRIC_HELP = {
  // ─── RingCentral ─────────────────────────────────────────────────────────
  calls: {
    title: "Calls",
    body: "Total phone calls in the selected window — both placed (outbound) and received (inbound), including missed.",
    source: "RingCentral call log",
  },
  avgCallLength: {
    title: "Avg call length",
    body: "Average duration of calls that actually connected. Calculated as total talk time ÷ number of connected calls. Ringing time and voicemails are excluded.",
    source: "RingCentral call log",
  },
  connectRate: {
    title: "Connect rate",
    body: "Share of call attempts that reached a live person. Calculated as connected calls ÷ attempted calls.",
    source: "RingCentral call log",
  },
  activeReps: {
    title: "Active reps",
    body: "Number of reps who placed or received at least 1 call in the selected window.",
    source: "RingCentral call log",
  },
  talkTime: {
    title: "Talk time",
    body: "Total seconds spent on connected calls in the window.",
    source: "RingCentral call log",
  },
  outboundCalls: {
    title: "Outbound calls",
    body: "Calls placed by the rep.",
    source: "RingCentral call log",
  },
  inboundCalls: {
    title: "Inbound calls",
    body: "Calls received by the rep (answered or missed).",
    source: "RingCentral call log",
  },
  missedCalls: {
    title: "Missed calls",
    body: "Inbound calls the rep didn't answer. Lower is better.",
    source: "RingCentral call log",
  },

  // ─── Microsoft Teams ─────────────────────────────────────────────────────
  onlineMeetings: {
    title: "Online meetings",
    body: "Calendar events where the rep is the organizer AND the event is flagged as a Teams/online meeting. In-person events in their calendar are intentionally excluded — they're not really sales touch points.",
    source: "Microsoft Graph /calendarView",
  },
  meetingScheduled: {
    title: "Time scheduled",
    body: "Sum of (end − start) across all online meetings in the window.",
    source: "Microsoft Graph /calendarView",
  },

  // ─── Outlook / M365 mailbox ──────────────────────────────────────────────
  mailboxEmails: {
    title: "Mailbox emails",
    body: "All emails sent + received through the rep's Outlook mailbox in the selected window. Includes replies, forwards, auto-replies, and calendar-invite responses — so it's typically higher than what a human would count as 'emails I composed'.",
    source: "Microsoft Graph email-activity report",
    caveat:
      "Microsoft publishes each day's data ~24 h after it ends. 'Today' is never available — it appears the next day. Max history is 28 days.",
  },
  emailsSent: {
    title: "Emails sent",
    body: "Outbound emails from the rep's Outlook mailbox on the selected day(s). Includes replies, forwards, calendar responses, and auto-replies.",
    source: "Microsoft Graph email-activity report",
    caveat:
      "24 h reporting lag. Different from 'Emails logged' in Dynamics — that's only emails explicitly tied to a CRM record.",
  },
  emailsReceived: {
    title: "Emails received",
    body: "Inbound emails into the rep's Outlook mailbox on the selected day(s). Includes newsletters, notifications, and threads they were CC'd on — not just 'real' replies from prospects.",
    source: "Microsoft Graph email-activity report",
    caveat: "24 h reporting lag.",
  },

  // ─── Dynamics 365 CRM ────────────────────────────────────────────────────
  crmTouches: {
    title: "CRM-logged touches",
    body: "Total activities the rep owns in Dynamics CRM (phonecalls + emails + appointments + tasks). These are touches that were *explicitly* logged in CRM — typically a small subset of all email/phone activity captured elsewhere.",
    source: "Dynamics 365 activitypointer",
  },
  crmCallsLogged: {
    title: "Calls logged in CRM",
    body: "phonecall activity records owned by the rep in Dynamics. Different from RingCentral 'Calls' — these are calls the rep manually logged against a CRM contact/account/opportunity.",
    source: "Dynamics 365 activitypointer",
  },
  crmEmailsLogged: {
    title: "Emails logged in CRM",
    body: "email activity records in Dynamics — emails that are tied to a CRM contact/account/opportunity. Different from 'Mailbox emails' which counts every email through Outlook.",
    source: "Dynamics 365 activitypointer",
  },
  crmAppointments: {
    title: "Appointments",
    body: "appointment activity records owned by the rep in Dynamics. These are CRM-tracked meetings — separate from Teams online meetings.",
    source: "Dynamics 365 activitypointer",
  },
  crmTasks: {
    title: "Tasks",
    body: "task activity records owned by the rep in Dynamics — to-dos, follow-ups, reminders.",
    source: "Dynamics 365 activitypointer",
  },
  openPipeline: {
    title: "Open pipeline value",
    body: "Sum of estimated value across opportunities currently in Open state, owned by the selected rep(s). Snapshot of right-now state, not range-filtered.",
    source: "Dynamics 365 opportunity",
  },
  oppsOpen: {
    title: "Open opportunities",
    body: "Number of opportunities currently in Open state (stateCode = 0).",
    source: "Dynamics 365 opportunity",
  },
  oppsWon: {
    title: "Won opportunities",
    body: "Opportunities that closed as Won during this window.",
    source: "Dynamics 365 opportunity",
  },
  oppsLost: {
    title: "Lost opportunities",
    body: "Opportunities that closed as Lost during this window.",
    source: "Dynamics 365 opportunity",
  },

  // ─── Coverage report ────────────────────────────────────────────────────
  coverageReport: {
    title: "Lead coverage",
    body:
      "For each rep: how many of their open leads in Dynamics they've actually touched (with a logged activity) during the selected window. 'Book' = open leads (state = Open) where the rep is the owner. 'Touched' = at least one activity owned by them, regarding that lead, in the window. Coverage % = touched ÷ book.",
    source: "Dynamics 365 lead ownership + activitypointer",
    caveat:
      "Only Dynamics activities count here, not raw RingCentral calls. Disqualified or qualified-and-converted leads are excluded from the book — coverage is about active prospects.",
  },
} as const;
