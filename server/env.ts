import { config as loadDotenv } from "dotenv";
import { resolveEnvFile } from "./paths.js";

const envPath = resolveEnvFile();
if (envPath) loadDotenv({ path: envPath });

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required env var: ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value.trim();
}

function optional(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : fallback;
}

function optionalInt(name: string, fallback: number): number {
  const value = process.env[name];
  if (!value) return fallback;
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  RC_CLIENT_ID: required("RC_CLIENT_ID"),
  RC_CLIENT_SECRET: required("RC_CLIENT_SECRET"),
  RC_JWT: required("RC_JWT"),
  RC_SERVER: optional("RC_SERVER", "https://platform.ringcentral.com"),
  PORT: optionalInt("PORT", 8765),
  POLL_INTERVAL_MS: optionalInt("POLL_INTERVAL_MS", 60_000),
  WEEK_POLL_INTERVAL_MS: optionalInt("WEEK_POLL_INTERVAL_MS", 5 * 60_000),
} as const;
