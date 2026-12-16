import { API_URL, api, getToken, type PaginatedResponse } from "./client";

export type OrphanOrigin = "pendente" | "auto" | "manual";
export type OrphanFilter = "pendentes" | "auto" | "manual" | "todos";

export interface ApiOrphanPhone {
  id: string;
  phone: string;
  amount: number;
  origin: OrphanOrigin;
  source_files: string[];
  farmer: { id: string; code: string; full_name: string } | null;
  linked_at: string | null;
  linked_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface OrphanSummary {
  count: number;
  amount: number;
  pending_count: number;
  pending_amount: number;
  auto_count: number;
  auto_amount: number;
  manual_count: number;
  manual_amount: number;
}

export interface OrphanParams {
  search?: string;
  origin?: OrphanFilter;
  page?: number;
  per_page?: number;
}

export type OrphanPage = PaginatedResponse<ApiOrphanPhone> & { summary: OrphanSummary };

export interface ReconcileResult {
  linked: number;
  linked_amount: number;
  ambiguous: number;
  still_pending: number;
}

interface DataEnvelope<T> {
  data: T;
}

/** Associar credita o valor ao agricultor e desassociar estorna-o — tudo na API. */
export const orphanPhonesApi = {
  list(params: OrphanParams = {}): Promise<OrphanPage> {
    return api.get<OrphanPage>("/orphan-phones", { ...params });
  },
  async reconcile(): Promise<ReconcileResult> {
    return (await api.post<DataEnvelope<ReconcileResult>>("/orphan-phones/reconcile")).data;
  },
  async link(id: string, farmerId: string, notes?: string): Promise<ApiOrphanPhone> {
    return (await api.post<DataEnvelope<ApiOrphanPhone>>(`/orphan-phones/${id}/link`, { farmer_id: farmerId, notes })).data;
  },
  async unlink(id: string): Promise<ApiOrphanPhone> {
    return (await api.post<DataEnvelope<ApiOrphanPhone>>(`/orphan-phones/${id}/unlink`)).data;
  },
  /** CSV completo (todas as páginas) gerado na API. */
  async exportCsv(params: Pick<OrphanParams, "search" | "origin">): Promise<Blob> {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.origin) query.set("origin", params.origin);
    const token = getToken();
    const res = await fetch(`${API_URL}/orphan-phones/export?${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error("Não foi possível exportar os telefones órfãos.");
    return res.blob();
  },
};
