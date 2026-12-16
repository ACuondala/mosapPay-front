import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { api } from "@/integrations/api/client";

export type AnomalyType = "duplicado" | "saldo_negativo" | "valor_fora_escalao" | "telefone_partilhado" | "bi_partilhado";

export interface Anomaly {
  anomaly_type: AnomalyType;
  severity: "alta" | "media" | "baixa";
  anomaly_key: string;
  farmer_id: string;
  farmer_code: string;
  farmer_name: string;
  province_id: string | null;
  province: string | null;
  municipality: string | null;
  school: string | null;
  details: {
    group_size?: number;
    phone?: string;
    bi?: string;
    recebido?: number;
    gasto?: number;
    saldo?: number;
    same_birth_date?: boolean;
  };
  related_codes: string[];
  resolved: boolean;
  resolved_as: string | null;
  resolved_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
}

export interface AnomaliesResponse {
  data: Anomaly[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    /** Escalões de incentivo esperados (Kz). */
    tiers: number[];
  };
  counts: Record<AnomalyType, number>;
  provinces: { id: string; name: string }[];
}

export const ANOMALY_LABELS: Record<AnomalyType, string> = {
  duplicado: "Produtor duplicado",
  saldo_negativo: "Saldo negativo",
  valor_fora_escalao: "Valor fora do escalão",
  telefone_partilhado: "Telefone partilhado",
  bi_partilhado: "BI partilhado",
};

interface UseAnomaliesParams {
  includeResolved: boolean;
  type?: AnomalyType | "all";
  provinceId?: string | "all";
  search?: string;
  page: number;
  perPage: number;
}

/**
 * Anomalias dos agricultores: a API detecta (sobre os agricultores visíveis
 * ao utilizador, com cache), filtra e pagina. O front só mostra.
 */
export function useAnomalies(params: UseAnomaliesParams) {
  const { includeResolved, type, provinceId, search, page, perPage } = params;
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["farmer-anomalies", { includeResolved, type, provinceId, search, page, perPage }],
    queryFn: () =>
      api.get<AnomaliesResponse>("/farmer-anomalies", {
        include_resolved: includeResolved ? 1 : 0,
        type: type && type !== "all" ? type : undefined,
        province_id: provinceId && provinceId !== "all" ? provinceId : undefined,
        search: search || undefined,
        page,
        per_page: perPage,
      }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["farmer-anomalies"] }), [qc]);

  return {
    data: query.data?.data ?? [],
    meta: query.data?.meta,
    total: query.data?.meta.total ?? 0,
    counts: query.data?.counts ?? ({} as Partial<Record<AnomalyType, number>>),
    provinces: query.data?.provinces ?? [],
    tiers: query.data?.meta.tiers ?? [],
    loading: query.isLoading,
    fetching: query.isFetching,
    error: query.error ? (query.error as Error).message : null,
    refresh,
  };
}
