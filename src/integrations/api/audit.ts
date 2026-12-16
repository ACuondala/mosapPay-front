import { api, type PaginatedResponse } from "./client";

export interface ApiAuditLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  user_id: string | null;
  user_name: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface AuditLogParams {
  search?: string;
  action?: string;
  entity_type?: string;
  /** Só nas ocorrências. */
  sim_status?: string;
  from?: string;
  to?: string;
  page?: number;
  per_page?: number;
}

export type AuditLogPage = PaginatedResponse<ApiAuditLog> & {
  meta: PaginatedResponse<ApiAuditLog>["meta"] & {
    facets?: { actions: string[]; entity_types: string[] };
  };
};

/** Auditoria só de leitura: os registos são escritos pela API. */
export const auditApi = {
  logs(params: AuditLogParams = {}): Promise<AuditLogPage> {
    return api.get<AuditLogPage>("/audit-logs", { ...params });
  },
  /** Pedidos de ajuda do POS por SIM bloqueado. */
  simOccurrences(params: AuditLogParams = {}): Promise<PaginatedResponse<ApiAuditLog>> {
    return api.get<PaginatedResponse<ApiAuditLog>>("/sim-occurrences", { ...params });
  },
};

/** Todas as páginas (de 100 em 100, o máximo da API) — para exportar CSV. */
export async function fetchAllAuditPages(
  load: (params: AuditLogParams) => Promise<PaginatedResponse<ApiAuditLog>>,
  params: AuditLogParams,
  maxRecords = 50_000,
): Promise<ApiAuditLog[]> {
  const all: ApiAuditLog[] = [];
  let page = 1;
  let last = 1;
  do {
    const res = await load({ ...params, page, per_page: 100 });
    all.push(...res.data);
    last = res.meta.last_page;
    page++;
  } while (page <= last && all.length < maxRecords);
  return all.slice(0, maxRecords);
}
