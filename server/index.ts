import path from "node:path";
import express from "express";
import { env } from "./env.js";
import { getHealth, getStats } from "./cache.js";
import { ensureFresh, startPolling } from "./poller.js";
import { loadGroups, saveGroups } from "./groups.js";
import { resolveWebDir } from "./paths.js";
import { ALL_RANGES, type TimeRange } from "./types.js";

const RANGE_SET = new Set<string>(ALL_RANGES);
function parseRange(input: unknown): TimeRange {
  return typeof input === "string" && RANGE_SET.has(input) ? (input as TimeRange) : "today";
}

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));

app.get("/api/health", (_req, res) => {
  res.json(getHealth());
});

app.get("/api/groups", async (_req, res, next) => {
  try {
    res.json(await loadGroups());
  } catch (err) {
    next(err);
  }
});

app.put("/api/groups", async (req, res, next) => {
  try {
    const doc = await saveGroups(req.body);
    res.json(doc);
  } catch (err) {
    next(err);
  }
});

app.get("/api/stats", async (req, res, next) => {
  try {
    const range = parseRange(req.query.range);
    await ensureFresh(range);
    const cached = getStats(range);
    if (!cached) {
      res.status(503).json({ error: "warming up", range });
      return;
    }
    res.json({ ...cached.data, cacheAgeMs: Date.now() - cached.updatedAt });
  } catch (err) {
    next(err);
  }
});

const webDist = resolveWebDir();
app.use(express.static(webDist, { index: false, maxAge: "1h" }));
app.get("*", (_req, res) => {
  res.sendFile(path.join(webDist, "index.html"));
});

const server = app.listen(env.PORT, () => {
  console.log(`[server] listening on http://localhost:${env.PORT}`);
  startPolling().catch((err) => console.error("[server] poller bootstrap error:", err));
});

const shutdown = (signal: string) => {
  console.log(`[server] received ${signal}, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
