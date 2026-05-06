import path from "node:path";
import { fileURLToPath } from "node:url";
import { promises as fs } from "node:fs";
import type { Group, GroupColor, GroupDoc } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GROUPS_PATH = path.resolve(__dirname, "../../groups.json");
const ALLOWED_COLORS: GroupColor[] = ["emerald", "violet", "amber", "sky", "rose", "teal"];

function emptyDoc(): GroupDoc {
  return { version: 1, updatedAt: new Date().toISOString(), groups: [] };
}

function isString(x: unknown): x is string {
  return typeof x === "string";
}

function sanitize(input: unknown): GroupDoc {
  if (!input || typeof input !== "object") return emptyDoc();
  const obj = input as Record<string, unknown>;
  const groupsRaw = Array.isArray(obj.groups) ? obj.groups : [];

  const seenIds = new Set<string>();
  const groups: Group[] = [];

  for (const g of groupsRaw) {
    if (!g || typeof g !== "object") continue;
    const r = g as Record<string, unknown>;
    const id = isString(r.id) ? r.id.trim() : "";
    const name = isString(r.name) ? r.name.trim() : "";
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    const color: GroupColor =
      isString(r.color) && (ALLOWED_COLORS as string[]).includes(r.color)
        ? (r.color as GroupColor)
        : "emerald";

    const members = Array.isArray(r.memberExtIds) ? r.memberExtIds.filter(isString) : [];
    groups.push({ id, name, color, memberExtIds: Array.from(new Set(members)) });
  }

  return {
    version: 1,
    updatedAt: isString(obj.updatedAt) ? obj.updatedAt : new Date().toISOString(),
    groups,
  };
}

let cache: GroupDoc | null = null;
let writeChain: Promise<void> = Promise.resolve();

export async function loadGroups(): Promise<GroupDoc> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(GROUPS_PATH, "utf8");
    cache = sanitize(JSON.parse(raw));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      cache = emptyDoc();
      await persist(cache);
    } else {
      console.warn("[groups] failed to read, using empty doc:", err);
      cache = emptyDoc();
    }
  }
  return cache;
}

async function persist(doc: GroupDoc): Promise<void> {
  const tmp = `${GROUPS_PATH}.tmp`;
  const body = JSON.stringify(doc, null, 2) + "\n";
  await fs.writeFile(tmp, body, "utf8");
  await fs.rename(tmp, GROUPS_PATH);
}

export async function saveGroups(input: unknown): Promise<GroupDoc> {
  const sanitized = sanitize(input);
  sanitized.updatedAt = new Date().toISOString();
  const queued = writeChain.then(async () => {
    await persist(sanitized);
    cache = sanitized;
  });
  writeChain = queued.catch((err) => {
    console.error("[groups] persist failed:", err);
  });
  await queued;
  return sanitized;
}
