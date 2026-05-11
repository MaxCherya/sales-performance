import { useQuery } from "@tanstack/react-query";

export interface MeResponse {
  userId: string;
  email: string;
  orgId: string | null;
  role: string | null;
  currency: string;
}

async function fetchMe(): Promise<MeResponse | null> {
  const res = await fetch("/api/me", { cache: "no-store", credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`/api/me ${res.status}`);
  return res.json();
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
}
