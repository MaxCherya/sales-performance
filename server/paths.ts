import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const execDir = path.dirname(process.execPath);

function firstExisting(candidates: string[]): string | null {
  for (const p of candidates) {
    try {
      if (existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return null;
}

export function resolveWebDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../web/dist"),
    path.join(execDir, "web"),
    path.resolve(process.cwd(), "web/dist"),
    path.resolve(process.cwd(), "web"),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  throw new Error(
    `Could not locate web assets. Searched:\n  ${candidates.join("\n  ")}`,
  );
}

export function resolveGroupsFile(): string {
  const candidates = [
    path.resolve(__dirname, "../../groups.json"),
    path.join(execDir, "groups.json"),
    path.resolve(process.cwd(), "groups.json"),
  ];
  return firstExisting(candidates) ?? path.join(execDir, "groups.json");
}

export function resolveEnvFile(): string | null {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.join(execDir, ".env"),
    path.resolve(__dirname, "../../.env"),
  ];
  return firstExisting(candidates);
}
