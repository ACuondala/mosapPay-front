import { api, type PaginatedResponse } from "./client";

export const SIM_STATUSES = [
  "Activo", "Pendente", "Pré activo", "Pré desactivado", "Desactivado", "Barrado", "Removido", "Desconhecido",
] as const;
export type SimStatus = (typeof SIM_STATUSES)[number];

export interface ApiSimCard {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
  province: string | null;
  municipality: string | null;
  eca: string | null;
  sim_status: SimStatus;
  sim_status_source: string | null;
  sim_status_updated_at: string | null;
}

export interface ApiSimStatusHistory {
  id: string;
  old_status: string | null;
  new_status: string;
  source: string;
  phone: string | null;
  notes: string | null;
  changed_by_name: string | null;
  created_at: string;
}

export interface SimCardParams {
  search?: string;
  sim_status?: SimStatus;
  province_id?: string;
  page?: number;
  per_page?: number;
}

export type SimCardPage = PaginatedResponse<ApiSimCard> & { summary: Record<SimStatus, number> };

interface DataEnvelope<T> {
  data: T;
}

export const simCardsApi = {
  list(params: SimCardParams = {}): Promise<SimCardPage> {
    return api.get<SimCardPage>("/sim-cards", { ...params });
  },
  async updateStatus(farmerId: string, payload: { sim_status: SimStatus; notes?: string | null }): Promise<ApiSimCard> {
    return (await api.patch<DataEnvelope<ApiSimCard>>(`/farmers/${farmerId}/sim-status`, payload)).data;
  },
  async history(farmerId: string): Promise<ApiSimStatusHistory[]> {
    return (await api.get<DataEnvelope<ApiSimStatusHistory[]>>(`/farmers/${farmerId}/sim-status-history`)).data;
  },
};
