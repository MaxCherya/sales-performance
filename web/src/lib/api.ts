import type { AggregatedStats, GroupDoc, HealthInfo, TimeRange } from "./types";

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchStats(range: TimeRange): Promise<AggregatedStats> {
  const res = await fetch(`/api/stats?range=${range}`, { cache: "no-store" });
  return jsonOrThrow<AggregatedStats>(res);
}

export async function fetchHealth(): Promise<HealthInfo> {
  const res = await fetch(`/api/health`, { cache: "no-store" });
  return jsonOrThrow<HealthInfo>(res);
}

export async function fetchGroups(): Promise<GroupDoc> {
  const res = await fetch(`/api/groups`, { cache: "no-store" });
  return jsonOrThrow<GroupDoc>(res);
}

export async function saveGroups(doc: GroupDoc): Promise<GroupDoc> {
  const res = await fetch(`/api/groups`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
  });
  return jsonOrThrow<GroupDoc>(res);
}
