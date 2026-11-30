import { useEffect, useState, useCallback } from "react";
import { api } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import { resolveScope, type ResolvedScope } from "@/lib/farmerScope";

export type AnomalyType = "duplicado" | "saldo_negativo" | "valor_fora_escalao" | "telefone_partilhado" | "bi_partilhado";

export interface Anomaly {
  anomaly_type: AnomalyType;
  severity: "alta" | "media" | "baixa";
  anomaly_key: string;
  farmer_code: string;
  farmer_name: string;
  province: string | null;
  municipality: string | null;
  school: string | null;
  details: Record<string, any>;
  related_codes: string[];
  resolved: boolean;
  resolved_notes: string | null;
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
  province?: string | "all";
  search?: string;
  page: number;
  perPage: number;
}

export function useAnomalies(params: UseAnomaliesParams) {
  const { includeResolved, type, province, search, page, perPage } = params;
  const { user, roles } = useAuth();
  const [data, setData] = useState<Anomaly[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [provinces, setProvinces] = useState<string[]>([]);
  const [scope, setScope] = useState<ResolvedScope | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshIndex, setRefreshIndex] = useState(0);

  const refresh = useCallback(() => setRefreshIndex((i) => i + 1), []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const sc = await resolveScope(user.id, roles);
        if (cancelled) return;
        setScope(sc);
        // A detecção (duplicados, telefone/BI partilhados) precisa de ver
        // todos os produtores de uma vez — só a resposta final vem paginada
        // do back, já filtrada por tipo/província/pesquisa.
        // /rpc/invoke embrulha sempre o retorno do RPC num {data: ...} — como
        // detect_farmer_anomalies devolve por si só um objecto {data, meta,
        // counts, provinces}, o resultado real vem em res.data.data, não em
        // res.data directamente.
        const res = await api.post<{
          data: {
            data: Anomaly[];
            meta: { total: number };
            counts: Record<string, number>;
            provinces: string[];
          };
        }>("/rpc/invoke", {
          name: "detect_farmer_anomalies",
          params: {
            p_scope: sc.scope,
            p_provinces: sc.provinces,
            p_ecas: sc.ecas,
            p_include_resolved: includeResolved,
            p_type: type && type !== "all" ? type : null,
            p_province: province && province !== "all" ? province : null,
            p_search: search || null,
            p_page: page,
            p_per_page: perPage,
          },
        });
        if (cancelled) return;
        setData(res.data?.data ?? []);
        setTotal(res.data?.meta?.total ?? 0);
        setCounts(res.data?.counts ?? {});
        setProvinces(res.data?.provinces ?? []);
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Erro ao carregar anomalias");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [user, roles, includeResolved, type, province, search, page, perPage, refreshIndex]);

  return { data, total, counts, provinces, scope, loading, error, refresh };
}
