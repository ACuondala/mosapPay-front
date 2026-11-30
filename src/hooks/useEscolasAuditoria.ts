import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

export type DuplicateRow = {
  schoolId: string;
  name: string;
  province: string;
  municipality: string;
  village: string | null;
  real: number;
  cached: number;
  delta: number;
  ok: boolean;
};

export type SimilarPair = {
  a: { id: string; name: string; province: string; municipality: string; farmers: number };
  b: { id: string; name: string; province: string; municipality: string; farmers: number };
  distance: number;
  reason: "levenshtein" | "containment" | "normalized_equal";
};

export type OrphanRow = {
  schoolName: string;
  orphanCount: number;
  examples: { code: string; name: string; province: string; municipality: string }[];
};

export type AuditoriaTotals = {
  schools: number;
  duplicateNames: number;
  duplicateRows: number;
  discrepant: number;
  similarPairs: number;
  orphans: number;
};

export type Paginated<T> = {
  data: T[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
};

const AUDIT_QUERY_ROOT = ["school-audit"] as const;

// A computação (duplicados/similares/órfãos) corre no backend
// (SchoolAuditService), com cache próprio de 30 min por assinatura de
// contagens — o frontend só pede a página que precisa mostrar.
export function useAuditoriaSummary() {
  return useQuery({
    queryKey: [...AUDIT_QUERY_ROOT, "summary"],
    queryFn: async () => (await api.get<{ data: AuditoriaTotals }>("/school-audit/summary")).data,
    staleTime: 60_000,
  });
}

// Força o backend a recalcular (ignora o cache de 30 min). Chamar antes de
// invalidar as queries do React Query, para que o refetch que se segue já
// apanhe o resultado novo.
export async function forceRecomputeAuditoria(): Promise<void> {
  await api.get("/school-audit/summary", { force: 1 });
}

export const AUDIT_QUERY_KEY = AUDIT_QUERY_ROOT;

function useAuditPage<T>(tab: "duplicates" | "similar" | "orphans", page: number, perPage: number) {
  return useQuery({
    queryKey: [...AUDIT_QUERY_ROOT, tab, page, perPage],
    queryFn: async () => api.get<Paginated<T>>(`/school-audit/${tab}`, { page, per_page: perPage }),
    placeholderData: keepPreviousData,
  });
}

export function useAuditoriaDuplicates(page: number, perPage = 10) {
  return useAuditPage<DuplicateRow>("duplicates", page, perPage);
}

export function useAuditoriaSimilar(page: number, perPage = 10) {
  return useAuditPage<SimilarPair>("similar", page, perPage);
}

export function useAuditoriaOrphans(page: number, perPage = 10) {
  return useAuditPage<OrphanRow>("orphans", page, perPage);
}

// Exportação CSV precisa do conjunto completo, não só da página visível —
// reaproveita o mesmo endpoint paginado pedindo tudo de uma vez (o backend
// já tem o resultado completo em cache, por isso isto não repete o cálculo).
export async function fetchAllAuditRows<T>(tab: "duplicates" | "similar" | "orphans"): Promise<T[]> {
  const res = await api.get<Paginated<T>>(`/school-audit/${tab}`, { page: 1, per_page: 1_000_000 });
  return res.data;
}
