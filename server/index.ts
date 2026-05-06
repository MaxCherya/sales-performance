import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { env } from "./env.js";
import { getHealth, getStats } from "./cache.js";
import { startPolling } from "./poller.js";
import { loadGroups, saveGroups } from "./groups.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

app.get("/api/stats", (req, res) => {
  const range = req.query.range === "week" ? "week" : "today";
  const cached = getStats(range);
  if (!cached) {
    res.status(503).json({ error: "warming up", range });
    return;
  }
  res.json({ ...cached.data, cacheAgeMs: Date.now() - cached.updatedAt });
});

const webDist = path.resolve(__dirname, "../../web/dist");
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
