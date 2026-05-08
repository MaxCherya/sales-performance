import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Lock, User as UserIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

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
          <div className="mt-1 text-sm text-muted-foreground">
            {mode === "signin" ? "Sign in to your workspace" : "Create your workspace"}
          </div>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-1 rounded-lg bg-white/5 p-1">
              {(["signin", "signup"] as const).map((m) => (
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
                  {m === "signin" ? "Sign in" : "Sign up"}
                </button>
              ))}
            </div>
            <CardTitle className="sr-only">{mode}</CardTitle>
          </CardHeader>
          <CardContent>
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
                value={email}
                onChange={setEmail}
                required
                autoComplete="email"
                placeholder="you@company.com"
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
                {mode === "signin" ? "Sign in" : "Create account"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="mt-4 text-center text-xs text-muted-foreground">
          Sessions are signed and stored as httpOnly cookies. Passwords are hashed
          with Argon2id.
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
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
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
          className="w-full rounded-md border border-white/10 bg-white/5 px-9 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-emerald-400/40 focus:bg-white/[0.07]"
        />
      </div>
    </label>
  );
}
