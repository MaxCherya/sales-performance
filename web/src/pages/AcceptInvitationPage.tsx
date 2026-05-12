import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  User as UserIcon,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useMe } from "@/hooks/use-me";
import {
  acceptInvitation,
  fetchInvitationLookup,
  type InvitationLookup,
} from "@/lib/api";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

export function AcceptInvitationPage() {
  const { invitationId } = useParams<{ invitationId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe();

  const [invite, setInvite] = useState<InvitationLookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const autoAcceptedRef = useRef(false);

  useEffect(() => {
    if (!invitationId) return;
    fetchInvitationLookup(invitationId)
      .then(setInvite)
      .catch((err: Error) => setLookupError(err.message));
  }, [invitationId]);

  const emailMatches =
    !!me.data && !!invite &&
    me.data.email.toLowerCase() === invite.email.toLowerCase();

  async function doAccept() {
    if (!invitationId || accepting) return;
    setAccepting(true);
    setAcceptError(null);
    try {
      await acceptInvitation(invitationId);
      setAccepted(true);
      await qc.invalidateQueries({ queryKey: ["me"] });
      await qc.invalidateQueries({ queryKey: ["stats"] });
      setTimeout(() => navigate("/", { replace: true }), 900);
    } catch (err) {
      setAcceptError(err instanceof Error ? err.message : "Accept failed");
    } finally {
      setAccepting(false);
    }
  }

  // Auto-accept the moment the user is signed in with the matching email —
  // makes the post-signup flow a single click of "Create account".
  useEffect(() => {
    if (
      emailMatches &&
      invite?.status === "pending" &&
      !accepted &&
      !accepting &&
      !autoAcceptedRef.current
    ) {
      autoAcceptedRef.current = true;
      void doAccept();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailMatches, invite?.status]);

  if (lookupError) {
    return (
      <Shell>
        <ErrorCard
          title="Invitation not found"
          body="The link may have been revoked, already used, or it's been mistyped. Ask the person who invited you to send a fresh one."
        />
      </Shell>
    );
  }

  if (!invite) {
    return (
      <Shell>
        <Card>
          <CardContent className="space-y-3 py-8">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </Shell>
    );
  }

  if (invite.status === "accepted") {
    return (
      <Shell>
        <ErrorCard
          title="Already accepted"
          body={`This invitation has already been used. If that wasn't you, ask an admin of ${invite.organizationName} for a new one.`}
        />
      </Shell>
    );
  }
  if (invite.status === "canceled") {
    return (
      <Shell>
        <ErrorCard
          title="Invitation revoked"
          body={`The invitation to ${invite.organizationName} was canceled by an admin.`}
        />
      </Shell>
    );
  }
  if (new Date(invite.expiresAt).getTime() < Date.now()) {
    return (
      <Shell>
        <ErrorCard
          title="Invitation expired"
          body={`This link expired on ${new Date(invite.expiresAt).toLocaleDateString()}. Ask for a fresh one.`}
        />
      </Shell>
    );
  }

  // Logged in, email mismatch.
  if (me.data && !emailMatches) {
    return (
      <Shell>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              Wrong account
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              You're signed in as{" "}
              <span className="font-medium text-foreground">{me.data.email}</span>,
              but this invitation is for{" "}
              <span className="font-medium text-foreground">{invite.email}</span>.
              Sign out and sign back in with the invited email to continue.
            </p>
            <Button
              variant="secondary"
              className="w-full"
              onClick={async () => {
                await authClient.signOut();
                await qc.invalidateQueries({ queryKey: ["me"] });
              }}
            >
              Sign out
            </Button>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  // Logged in with matching email — show progress / success.
  if (me.data && emailMatches) {
    return (
      <Shell>
        <Card>
          <CardContent className="space-y-3 py-8 text-center">
            {accepted ? (
              <>
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <div className="text-base font-medium">
                  Welcome to {invite.organizationName}
                </div>
                <p className="text-sm text-muted-foreground">
                  Taking you to the dashboard…
                </p>
              </>
            ) : (
              <>
                <Loader2 className="mx-auto h-10 w-10 animate-spin text-emerald-400" />
                <div className="text-base font-medium">
                  Joining {invite.organizationName}…
                </div>
                {acceptError && (
                  <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {acceptError}
                  </p>
                )}
                {acceptError && (
                  <Button onClick={doAccept} className="mx-auto">
                    Try again
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </Shell>
    );
  }

  // Not logged in yet — show the invite-themed auth form.
  return (
    <Shell>
      <InviteAuth invite={invite} />
    </Shell>
  );
}

function InviteAuth({ invite }: { invite: InvitationLookup }) {
  // Default to signup since most invitees won't have an account yet, but let
  // them flip to sign-in if they already do.
  const [mode, setMode] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const qc = useQueryClient();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          email: invite.email,
          password,
          name,
        });
        if (res.error)
          throw new Error(res.error.message ?? "Sign-up failed");
      } else {
        const res = await authClient.signIn.email({
          email: invite.email,
          password,
        });
        if (res.error)
          throw new Error(res.error.message ?? "Sign-in failed");
      }
      await qc.invalidateQueries({ queryKey: ["me"] });
      // The page's auto-accept effect will fire once useMe() returns the new
      // session.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  const inviterLabel = invite.inviter?.name
    ? `${invite.inviter.name} (${invite.inviter.email})`
    : (invite.inviter?.email ?? "An admin");

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          Join {invite.organizationName}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {inviterLabel} invited <span className="text-foreground">{invite.email}</span>{" "}
          as <span className="text-foreground">{invite.role}</span>.
        </p>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex items-center gap-1 rounded-lg bg-white/5 p-1">
          {(["signup", "signin"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                mode === m
                  ? "bg-emerald-500/15 text-emerald-200"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "signin" ? "I already have an account" : "Create account"}
            </button>
          ))}
        </div>
        <form onSubmit={onSubmit} className="space-y-3">
          {mode === "signup" && (
            <Field
              icon={<UserIcon className="h-4 w-4" />}
              label="Name"
              type="text"
              value={name}
              onChange={setName}
              required
              autoComplete="name"
              placeholder="Your name"
            />
          )}
          <Field
            icon={<Mail className="h-4 w-4" />}
            label="Email"
            type="email"
            value={invite.email}
            onChange={() => undefined}
            disabled
            autoComplete="email"
          />
          <Field
            icon={<Lock className="h-4 w-4" />}
            label="Password"
            type="password"
            value={password}
            onChange={setPassword}
            required
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            placeholder={mode === "signup" ? "At least 10 characters" : "••••••••"}
            minLength={mode === "signup" ? 10 : undefined}
          />
          {error && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {mode === "signin" ? "Sign in & join" : "Create account & join"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md"
      >
        <div className="mb-6 text-center">
          <div className="text-2xl font-semibold tracking-tight text-foreground">
            Sales Performance
          </div>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

function ErrorCard({ title, body }: { title: string; body: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4 text-rose-300" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  );
}

function Field({
  icon,
  label,
  type,
  value,
  onChange,
  required,
  autoComplete,
  placeholder,
  minLength,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  autoComplete?: string;
  placeholder?: string;
  minLength?: number;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
          {icon}
        </span>
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength={minLength}
          disabled={disabled}
          className={cn(
            "w-full rounded-md border border-white/10 bg-white/5 px-9 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-emerald-400/40 focus:bg-white/[0.07]",
            disabled && "cursor-not-allowed opacity-70",
          )}
        />
      </div>
    </label>
  );
}
