import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { fetchOrg, updateOrg } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { CURRENCY_OPTIONS } from "@/lib/money";
import { cn } from "@/lib/utils";
import { PageHeader } from "./IntegrationsPage";

export function SettingsPage() {
  const { data: me } = useMe();
  const isOwner = me?.role === "owner";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        subtitle="Your account, security, and workspace."
      />

      <ProfileCard />
      <PasswordCard />
      <TwoFactorCard />
      <PasskeysCard />
      <OrgCard canEdit={isOwner} />
    </div>
  );
}

// ─── shared field components ─────────────────────────────────────────────────

function FieldLabel({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-md border border-border/70 bg-navy-800/70 px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-gold-500/55 focus:bg-navy-700/70 disabled:opacity-50",
        props.className,
      )}
    />
  );
}

function StatusToast({
  kind,
  children,
}: {
  kind: "success" | "error";
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-md border px-3 py-2 text-xs",
        kind === "success"
          ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-200"
          : "border-rose-500/30 bg-rose-950/40 text-rose-200",
      )}
    >
      {children}
    </div>
  );
}

// ─── profile (name + image) ──────────────────────────────────────────────────

function ProfileCard() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [name, setName] = useState("");
  const [image, setImage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    setName(me?.email ? "" : ""); // placeholder reset
  }, [me?.userId]);

  // Fetch current name from session (better-auth /me doesn't include name in our shape).
  const { data: session } = useQuery({
    queryKey: ["auth", "session"],
    queryFn: () => authClient.getSession(),
    staleTime: 60_000,
  });

  useEffect(() => {
    const u = session?.data?.user;
    if (u) {
      setName(u.name);
      setImage(u.image ?? "");
    }
  }, [session?.data?.user?.id, session?.data?.user?.name, session?.data?.user?.image]);

  const mut = useMutation({
    mutationFn: async () => {
      const res = await authClient.updateUser({
        name: name.trim(),
        image: image.trim() || null,
      });
      if (res.error) throw new Error(res.error.message ?? "Update failed");
    },
    onSuccess: () => {
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2500);
      qc.invalidateQueries({ queryKey: ["auth", "session"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    mut.mutate();
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <UserRound className="h-4 w-4 text-gold-300" />
        <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Profile</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Display name">
              <TextInput
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
                placeholder="Your name"
              />
            </FieldLabel>
            <FieldLabel label="Email">
              <TextInput
                type="email"
                value={me?.email ?? ""}
                disabled
                readOnly
              />
            </FieldLabel>
          </div>
          <FieldLabel
            label="Avatar URL"
            hint="Optional. Paste a public image URL — file upload is on the followups list."
          >
            <TextInput
              type="url"
              value={image}
              onChange={(e) => setImage(e.target.value)}
              placeholder="https://…/avatar.png"
            />
          </FieldLabel>
          {error && <StatusToast kind="error">{error}</StatusToast>}
          {success && <StatusToast kind="success">Profile updated.</StatusToast>}
          <div className="flex justify-end">
            <Button type="submit" disabled={mut.isPending}>
              {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ─── password ────────────────────────────────────────────────────────────────

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const mut = useMutation({
    mutationFn: async () => {
      if (next !== confirm) throw new Error("New passwords don't match");
      if (next.length < 10) throw new Error("Use at least 10 characters");
      const res = await authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: revokeOthers,
      });
      if (res.error) throw new Error(res.error.message ?? "Failed");
    },
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setConfirm("");
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    mut.mutate();
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <Lock className="h-4 w-4 text-gold-300" />
        <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Change password</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-3">
          <FieldLabel label="Current password">
            <TextInput
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
              autoComplete="current-password"
            />
          </FieldLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="New password">
              <TextInput
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                required
                minLength={10}
                autoComplete="new-password"
              />
            </FieldLabel>
            <FieldLabel label="Confirm new password">
              <TextInput
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={10}
                autoComplete="new-password"
              />
            </FieldLabel>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={revokeOthers}
              onChange={(e) => setRevokeOthers(e.target.checked)}
              className="h-3.5 w-3.5 accent-gold-500"
            />
            Sign out other sessions on every device
          </label>
          {error && <StatusToast kind="error">{error}</StatusToast>}
          {success && (
            <StatusToast kind="success">Password updated.</StatusToast>
          )}
          <div className="flex justify-end">
            <Button type="submit" disabled={mut.isPending}>
              {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Update password
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ─── two-factor (TOTP) ───────────────────────────────────────────────────────

function TwoFactorCard() {
  const qc = useQueryClient();
  const { data: session } = useQuery({
    queryKey: ["auth", "session"],
    queryFn: () => authClient.getSession(),
    staleTime: 60_000,
  });
  const enabled = !!(session?.data?.user as { twoFactorEnabled?: boolean })
    ?.twoFactorEnabled;

  const [step, setStep] = useState<"idle" | "verify" | "done">("idle");
  const [password, setPassword] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const enableMut = useMutation({
    mutationFn: async () => {
      const res = await authClient.twoFactor.enable({ password });
      if (res.error) throw new Error(res.error.message ?? "Failed");
      setTotpUri(res.data?.totpURI ?? null);
      setBackupCodes(res.data?.backupCodes ?? null);
      setStep("verify");
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  const verifyMut = useMutation({
    mutationFn: async () => {
      const res = await authClient.twoFactor.verifyTotp({ code });
      if (res.error) throw new Error(res.error.message ?? "Failed");
      setStep("done");
      qc.invalidateQueries({ queryKey: ["auth", "session"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  const disableMut = useMutation({
    mutationFn: async () => {
      const res = await authClient.twoFactor.disable({ password });
      if (res.error) throw new Error(res.error.message ?? "Failed");
      setPassword("");
      setStep("idle");
      qc.invalidateQueries({ queryKey: ["auth", "session"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  function reset() {
    setStep("idle");
    setPassword("");
    setCode("");
    setTotpUri(null);
    setBackupCodes(null);
    setError(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-gold-300" />
        <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Two-factor authentication</CardTitle>
        {enabled && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-emerald-200">
            <CheckCircle2 className="h-3 w-3" />
            on
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!enabled && step === "idle" && (
          <>
            <p className="text-sm text-muted-foreground">
              Add a one-time code from an authenticator app (Google
              Authenticator, 1Password, Authy) to your sign-in.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <FieldLabel label="Confirm your password">
                <TextInput
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-72"
                />
              </FieldLabel>
              <Button
                type="button"
                onClick={() => {
                  setError(null);
                  enableMut.mutate();
                }}
                disabled={enableMut.isPending || !password}
              >
                {enableMut.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Enable 2FA
              </Button>
            </div>
          </>
        )}

        {step === "verify" && totpUri && (
          <div className="space-y-3 rounded-lg border border-border/70 bg-navy-900/50 p-4">
            <div className="eyebrow">
              Step 1 — scan in your authenticator
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(totpUri)}`}
                alt="TOTP QR"
                className="h-44 w-44 rounded-md bg-white"
              />
              <div className="min-w-0 flex-1 space-y-2 text-xs text-muted-foreground">
                <div>Or paste this URI manually:</div>
                <code className="block break-all rounded-md bg-navy-950/70 p-2 font-mono text-[11px] text-foreground/80">
                  {totpUri}
                </code>
              </div>
            </div>

            {backupCodes && (
              <div className="rounded-md border border-amber-500/30 bg-amber-950/40 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <TriangleAlert className="h-3.5 w-3.5" />
                  Backup codes — save these somewhere safe
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-xs text-amber-100 sm:grid-cols-4">
                  {backupCodes.map((c) => (
                    <code key={c} className="rounded bg-navy-950/70 px-2 py-1">
                      {c}
                    </code>
                  ))}
                </div>
                <div className="mt-2 text-[11px] text-amber-200/70">
                  Each code works once if you lose your authenticator. They
                  won't be shown again.
                </div>
              </div>
            )}

            <div className="eyebrow">
              Step 2 — enter a code from your app
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <FieldLabel label="6-digit code">
                <TextInput
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="w-40 font-mono text-base tracking-[0.5em]"
                  autoComplete="one-time-code"
                />
              </FieldLabel>
              <Button
                type="button"
                onClick={() => {
                  setError(null);
                  verifyMut.mutate();
                }}
                disabled={verifyMut.isPending || code.length !== 6}
              >
                {verifyMut.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Verify &amp; finish
              </Button>
              <Button type="button" variant="outline" onClick={reset}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {(step === "done" || (enabled && step !== "verify")) && (
          <>
            <p className="text-sm text-muted-foreground">
              Two-factor is active. Sign-ins on this account require a code
              from your authenticator.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <FieldLabel label="Confirm your password to disable">
                <TextInput
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-72"
                />
              </FieldLabel>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setError(null);
                  disableMut.mutate();
                }}
                disabled={disableMut.isPending || !password}
              >
                {disableMut.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Disable 2FA
              </Button>
            </div>
          </>
        )}

        {error && <StatusToast kind="error">{error}</StatusToast>}
      </CardContent>
    </Card>
  );
}

// ─── passkeys ────────────────────────────────────────────────────────────────

function PasskeysCard() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["passkeys"],
    queryFn: async () => {
      const res = await authClient.passkey.listUserPasskeys();
      if (res.error) throw new Error(res.error.message ?? "Failed");
      return res.data ?? [];
    },
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const res = await authClient.passkey.addPasskey({
        name: name.trim() || "My device",
      });
      if (res?.error) throw new Error(res.error.message ?? "Cancelled");
    },
    onSuccess: () => {
      setName("");
      refetch();
      qc.invalidateQueries({ queryKey: ["auth", "session"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  const removeMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await authClient.passkey.deletePasskey({ id });
      if (res.error) throw new Error(res.error.message ?? "Failed");
    },
    onSuccess: () => refetch(),
    onError: (err) => setError(err instanceof Error ? err.message : "Failed"),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <Fingerprint className="h-4 w-4 text-gold-300" />
        <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Passkeys</CardTitle>
        {data && data.length > 0 && (
          <span className="ml-auto text-xs text-muted-foreground">
            {data.length} registered
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Sign in with Touch ID, Face ID, Windows Hello, or a security key.
          Passkeys are phishing-resistant and skip passwords entirely.
        </p>

        <div className="rounded-lg border border-border/70 bg-navy-900/50 p-3">
          <div className="flex flex-wrap items-end gap-3">
            <FieldLabel label="Device name (so you can recognise it later)">
              <TextInput
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="MacBook · Touch ID"
                maxLength={120}
                className="w-72"
              />
            </FieldLabel>
            <Button
              type="button"
              onClick={() => {
                setError(null);
                addMut.mutate();
              }}
              disabled={addMut.isPending}
            >
              {addMut.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Add passkey
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="text-xs text-muted-foreground">Loading…</div>
        ) : !data || data.length === 0 ? (
          <div className="text-xs text-muted-foreground">
            No passkeys yet. Add one above.
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {data.map((pk) => (
              <li
                key={pk.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-gold-500/40 bg-navy-900/60 text-gold-300">
                    <Fingerprint className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {pk.name || "Passkey"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Added{" "}
                      {pk.createdAt
                        ? new Date(pk.createdAt).toLocaleDateString()
                        : "—"}{" "}
                      · {pk.deviceType}
                    </div>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (confirm(`Remove "${pk.name || "this passkey"}"?`)) {
                      removeMut.mutate(pk.id);
                    }
                  }}
                  disabled={removeMut.isPending}
                >
                  <Trash2 className="mr-1 h-3 w-3" />
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        {error && <StatusToast kind="error">{error}</StatusToast>}
      </CardContent>
    </Card>
  );
}

// ─── organization ────────────────────────────────────────────────────────────

function OrgCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["org"],
    queryFn: fetchOrg,
  });
  const org = data?.org ?? null;

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [logo, setLogo] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!org) return;
    setName(org.name);
    setSlug(org.slug);
    setLogo(org.logo ?? "");
    setCurrency(org.currency ?? "USD");
  }, [org?.id, org?.name, org?.slug, org?.logo, org?.currency]);

  const mut = useMutation({
    mutationFn: () =>
      updateOrg({
        name: name.trim(),
        slug: slug.trim(),
        logo: logo.trim() ? logo.trim() : null,
        currency,
      }),
    onSuccess: () => {
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2500);
      qc.invalidateQueries({ queryKey: ["org"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => {
      const m = err instanceof Error ? err.message : "Failed";
      setError(
        m === "slug_taken" ? "That slug is already in use by another org." : m,
      );
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    mut.mutate();
  }

  if (isLoading || !org) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Building2 className="h-4 w-4 text-gold-300" />
          <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Organization</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-xs text-muted-foreground">Loading…</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <Building2 className="h-4 w-4 text-gold-300" />
        <CardTitle className="font-display text-[1.35rem] font-normal tracking-tight">Organization</CardTitle>
        <span className="ml-auto text-xs text-muted-foreground">
          {org._count.members} {org._count.members === 1 ? "member" : "members"}
        </span>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="flex items-center gap-3">
            {org.logo ? (
              <img
                src={org.logo}
                alt={org.name}
                className="h-12 w-12 flex-shrink-0 rounded-lg object-cover ring-1 ring-border/70"
              />
            ) : (
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg border border-gold-500/40 bg-navy-900/60 text-gold-300">
                <Building2 className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-foreground">
                {org.name}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                /{org.slug}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Name">
              <TextInput
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit}
                required
                maxLength={120}
              />
            </FieldLabel>
            <FieldLabel
              label="Slug"
              hint="Lowercase letters, digits, and hyphens. Used in URLs later."
            >
              <TextInput
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                disabled={!canEdit}
                required
                pattern="^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$"
                minLength={2}
                maxLength={60}
              />
            </FieldLabel>
          </div>

          <FieldLabel
            label="Logo URL"
            hint="Optional. File upload coming later — paste a public image URL for now."
          >
            <TextInput
              type="url"
              value={logo}
              onChange={(e) => setLogo(e.target.value)}
              disabled={!canEdit}
              placeholder="https://…/logo.png"
            />
          </FieldLabel>

          <FieldLabel
            label="Currency"
            hint="Used for pipeline values and any money displayed on the dashboard."
          >
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              disabled={!canEdit}
              className={cn(
                "w-full rounded-md border border-border/70 bg-navy-800/70 px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-gold-500/55 focus:bg-navy-700/70 disabled:opacity-50",
              )}
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </FieldLabel>

          {!canEdit && (
            <div className="rounded-md border border-border/70 bg-navy-900/50 px-3 py-2 text-xs text-muted-foreground">
              Only the workspace owner can edit organization details.
            </div>
          )}

          {error && <StatusToast kind="error">{error}</StatusToast>}
          {success && (
            <StatusToast kind="success">
              <Check className="-ml-0.5 mr-1 inline h-3 w-3" />
              Saved.
            </StatusToast>
          )}

          {canEdit && (
            <div className="flex justify-end">
              <Button type="submit" disabled={mut.isPending}>
                {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save changes
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
