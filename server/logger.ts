import { pino } from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug"),
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "req.headers['x-api-key']",
      "res.headers['set-cookie']",
      "*.password",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
      "*.jwt",
      "*.secret",
      "*.encryptedCredentials",
      "*.RC_JWT",
      "*.RC_CLIENT_SECRET",
      "*.ENCRYPTION_KEY",
      "*.DATABASE_URL",
      "*.BETTER_AUTH_SECRET",
    ],
    censor: "[REDACTED]",
  },
  formatters: {
    level: (label) => ({ level: label }),
  },
  base: { service: "sales-performance" },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;
