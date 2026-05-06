import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchGroups, saveGroups } from "@/lib/api";
import type { Group, GroupDoc } from "@/lib/types";

const KEY = ["groups"] as const;

export function useGroups() {
  return useQuery({
    queryKey: KEY,
    queryFn: fetchGroups,
    staleTime: 30_000,
  });
}

export function useSaveGroups() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: saveGroups,
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<GroupDoc>(KEY);
      qc.setQueryData<GroupDoc>(KEY, next);
      return { prev };
    },
    onError: (_err, _next, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function nextGroupId(doc: GroupDoc): string {
  let max = 0;
  for (const g of doc.groups) {
    const m = /^g(\d+)$/.exec(g.id);
    if (m) max = Math.max(max, parseInt(m[1]!, 10));
  }
  return `g${max + 1}`;
}

export function withUpsertedGroup(doc: GroupDoc, group: Group): GroupDoc {
  const idx = doc.groups.findIndex((g) => g.id === group.id);
  const groups =
    idx === -1
      ? [...doc.groups, group]
      : doc.groups.map((g, i) => (i === idx ? group : g));
  return { ...doc, groups };
}

export function withRemovedGroup(doc: GroupDoc, id: string): GroupDoc {
  return { ...doc, groups: doc.groups.filter((g) => g.id !== id) };
}
