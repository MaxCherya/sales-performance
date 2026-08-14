import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Lock, User as UserIcon, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

// Sign-in screen — the "front door of the bank". A single card centred on
// deep navy paper. The card has a gold seal at the top and a small
// security note at the bottom, so the first thing a new user sees signals
// custody, not a startup landing page.
export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const qc = useQueryClient();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({ email, password, name });
        if (res.error) throw new Error(res.error.message ?? "Sign-up failed");
      } else {
        const res = await authClient.signIn.email({ email, password });
        if (res.error) throw new Error(res.error.message ?? "Sign-in failed");
      }
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-md"
      >
        {/* Brand mark & greeting. */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-sm border border-gold-500/50 bg-navy-950/80 shadow-[inset_0_1px_0_0_oklch(0.94_0.03_82/0.18)]">
            <span className="text-[0.72rem] font-semibold tracking-[0.2em] text-gold-300">
              SP
            </span>
          </div>
          <div className="eyebrow">Vita Intelligence</div>
          <div className="mt-2 font-display text-2xl font-normal tracking-tight text-foreground">
            Sales Performance
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            {mode === "signin"
              ? "Sign in to your workspace"
              : "Create your workspace"}
          </div>
        </div>

        <Card className="pattern-guilloche">
          <CardContent className="p-6 pt-6">
            {/* Segmented tab — sign in / create. */}
            <div className="mb-5 flex items-center gap-0.5 rounded-md border border-border/60 bg-navy-900/60 p-1">
              {(["signin", "signup"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError(null);
                  }}
                  className={cn(
                    "relative flex-1 rounded-sm px-3 py-1.5 text-[0.78rem] font-medium transition-colors",
                    mode === m
                      ? "bg-navy-700/90 text-foreground shadow-[inset_0_-1px_0_0_oklch(0.78_0.095_82/0.70)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {m === "signin" ? "Sign in" : "Open workspace"}
                </button>
              ))}
            </div>

            <form onSubmit={onSubmit} className="space-y-4">
              {mode === "signup" && (
                <Field
                  icon={<UserIcon className="h-3.5 w-3.5" />}
                  label="Full name"
                  type="text"
                  value={name}
                  onChange={setName}
                  required
                  autoComplete="name"
                  placeholder="Your full name"
                />
              )}
              <Field
                icon={<Mail className="h-3.5 w-3.5" />}
                label="Email address"
                type="email"
                value={email}
                onChange={setEmail}
                required
                autoComplete="email"
                placeholder="you@company.com"
              />
              <Field
                icon={<Lock className="h-3.5 w-3.5" />}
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
                <div className="rounded-sm border border-rose-500/30 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="gold"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {mode === "signin" ? "Sign in securely" : "Create workspace"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="mt-5 flex items-center justify-center gap-2 text-[0.7rem] uppercase tracking-[0.18em] text-muted-foreground/80">
          <ShieldCheck className="h-3.5 w-3.5 text-gold-500/80" />
          <span>httpOnly session · Argon2id hashing · TLS in transit</span>
        </div>
      </motion.div>
    </div>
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
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.7rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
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
          className="w-full rounded-sm border border-border/70 bg-navy-950/60 px-9 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-gold-500/60 focus:bg-navy-900/60 focus:ring-2 focus:ring-gold-500/15"
        />
      </div>
    </label>
  );
}
