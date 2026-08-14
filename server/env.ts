import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { resolveEnvFile } from "./paths.js";

const envPath = resolveEnvFile();
if (envPath) loadDotenv({ path: envPath });

const booleanString = z
  .union([z.literal("true"), z.literal("false"), z.literal("1"), z.literal("0"), z.literal("")])
  .transform((v) => v === "true" || v === "1");

/**
 * 32-byte AES-256 key encoded as base64. Validated so a typo never silently
 * degrades to a weaker key. Required from Phase 1 onward.
 */
const encryptionKeySchema = z
  .string()
  .refine(
    (v) => {
      try {
        return Buffer.from(v, "base64").length === 32;
      } catch {
        return false;
      }
    },
    { message: "ENCRYPTION_KEY must be a 32-byte AES-256 key, base64-encoded" },
  );

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8765),

  // RC_* are only used by the bootstrap script to seed the default org's
  // integration row. After that they're optional — credentials live in DB.
  RC_CLIENT_ID: z.string().optional(),
  RC_CLIENT_SECRET: z.string().optional(),
  RC_JWT: z.string().optional(),
  RC_SERVER: z.string().url().default("https://platform.ringcentral.com"),

  // Microsoft 365 + Dynamics. Like RC_*, these are only consulted by bootstrap
  // to seed the default org's integration row when the DB is empty.
  MS_TENANT_ID: z.string().uuid().optional(),
  MS_CLIENT_ID: z.string().uuid().optional(),
  MS_CLIENT_SECRET: z.string().optional(),
  DYNAMICS_URL: z.string().url().optional(),

  DATABASE_URL: z.string().url("DATABASE_URL must be a valid postgresql:// URL"),

  // better-auth — required when auth routes are mounted (Phase 2). Optional now.
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),

  POLL_INTERVAL_MS: z.coerce.number().int().min(10_000).default(60_000),
  WEEK_POLL_INTERVAL_MS: z.coerce.number().int().min(60_000).default(5 * 60_000),

  TRUST_PROXY: booleanString.optional().default(false),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).optional(),
  ALLOWED_ORIGINS: z.string().optional(),

  // Wave-2 kill switch for Teams meeting transcripts + recordings. Off by
  // default so the feature stays behind a flag until the tenant admin has
  // (a) admin-consented OnlineMeetingTranscript.Read.All /
  //     OnlineMeetingRecording.Read.All, and
  // (b) granted the Teams Application Access Policy for this app.
  // The transcript route returns 503 when this is false regardless of scopes.
  MS_TRANSCRIPTS_ENABLED: booleanString.optional().default(false),

  ENCRYPTION_KEY: encryptionKeySchema,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join(".") || "(env)"}: ${i.message}`)
    .join("\n");
  // Use console.error here because the logger may pull env at boot time.
  // Emit one structured JSON line for the log aggregator AND a human line.
  console.error(
    JSON.stringify({
      level: "fatal",
      msg: "env_validation_failed",
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join(".") || "(env)",
        message: i.message,
      })),
    }),
  );
  console.error(`[env] invalid configuration:\n${issues}`);
  console.error("[env] copy .env.example to .env and fill in the required values.");
  process.exit(1);
}

// Production guard: require TLS to Postgres. SECURITY.md commits to TLS-only
// connections; without this check a misconfigured DATABASE_URL silently
// downgrades to plaintext (cleartext credentials and call data over the wire).
// In dev / docker-compose, TLS is unnecessary so we only enforce in prod.
if (parsed.data.NODE_ENV === "production") {
  const dbUrl = parsed.data.DATABASE_URL;
  const isLocalhost = /@(localhost|127\.0\.0\.1)(:|\/)/.test(dbUrl);
  if (!isLocalhost && !/[?&]sslmode=(require|verify-ca|verify-full)/i.test(dbUrl)) {
    console.error(
      JSON.stringify({
        level: "fatal",
        msg: "database_url_missing_sslmode",
        hint: "Append ?sslmode=require to DATABASE_URL (or sslmode=verify-full for stronger CA pinning).",
      }),
    );
    process.exit(1);
  }
}

const allowedOriginsList = parsed.data.ALLOWED_ORIGINS
  ? parsed.data.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : [];

export const env = {
  ...parsed.data,
  ALLOWED_ORIGINS: allowedOriginsList,
} as const;
