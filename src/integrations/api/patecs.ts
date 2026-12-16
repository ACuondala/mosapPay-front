import { api } from "./client";
import type { ApiFarmer } from "./farmers";

/**
 * Pacotes tecnológicos (/api/v1/patecs), composição, períodos agrícolas e
 * atribuição multi-PATEC. As regras (pacote ativo, ligado ao período, acesso
 * geográfico, distribuição equilibrada) ficam todas na API.
 */

interface DataEnvelope<T> {
  data: T;
}

export interface ApiPatecCatalog {
  id: string;
  code: string;
  name: string;
  description: string | null;
  cultures: string[] | null;
  icon: string;
  color_token: string;
  legacy_number: number | null;
  sort_order: number;
  is_active: boolean;
  season_ids: string[];
  items_count: number;
  /** Agricultores visíveis para o utilizador com este pacote. */
  farmers_count: number;
  created_at: string;
  updated_at: string;
}

export interface PatecPayload {
  code?: string;
  name?: string;
  description?: string | null;
  /** Lista ou texto ("Milho + Feijão"): a API separa por "+" ou ",". */
  cultures?: string[] | string | null;
  icon?: string;
  color_token?: string;
  legacy_number?: number | null;
  sort_order?: number;
  is_active?: boolean;
  /** Sem season_ids, os períodos mantêm-se. */
  season_ids?: string[];
}

export interface ApiSeason {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  notes: string | null;
  patec_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface SeasonPayload {
  name?: string;
  start_date?: string;
  end_date?: string;
  is_active?: boolean;
  notes?: string | null;
  patec_ids?: string[];
}

export type PatecItemCategory = "agricultura" | "pecuaria";

export interface ApiPatecItem {
  id: string;
  patec_id: string;
  category: PatecItemCategory;
  subcategory: string | null;
  culture: string | null;
  name: string;
  base_quantity: number | null;
  unit: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface PatecItemPayload {
  category?: PatecItemCategory;
  subcategory?: string;
  culture?: string | null;
  name?: string;
  base_quantity?: number;
  unit?: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface PatecSummary {
  total: number;
  assigned: number;
  unassigned: number;
  patecs: { id: string; code: string; farmers_count: number }[];
}

/** Agricultores a quem atribuir: qualquer combinação de listas. */
export interface PatecAssignTarget {
  farmer_ids?: string[];
  province_ids?: string[];
  municipality_ids?: string[];
  eca_ids?: string[];
}

/** Nº de produtores visíveis por região (id => nº). Regiões sem produtores não vêm. */
export interface PatecRegionCounts {
  provinces: Record<string, number>;
  municipalities: Record<string, number>;
  ecas: Record<string, number>;
}

export interface PatecAssignResult {
  matched: number;
  assigned: number;
  /** Já tinham o pacote. */
  skipped: number;
}

export interface PatecDistributeResult {
  total: number;
  distribution: { id: string; code: string; name: string; count: number }[];
}

export const patecsApi = {
  async list(activeOnly = false): Promise<ApiPatecCatalog[]> {
    return (await api.get<DataEnvelope<ApiPatecCatalog[]>>("/patecs", activeOnly ? { active: 1 } : {})).data;
  },

  async create(payload: PatecPayload): Promise<ApiPatecCatalog> {
    return (await api.post<DataEnvelope<ApiPatecCatalog>>("/patecs", payload)).data;
  },

  async update(id: string, payload: PatecPayload): Promise<ApiPatecCatalog> {
    return (await api.patch<DataEnvelope<ApiPatecCatalog>>(`/patecs/${id}`, payload)).data;
  },

  remove(id: string): Promise<void> {
    return api.delete(`/patecs/${id}`);
  },

  async summary(provinceId?: string | null): Promise<PatecSummary> {
    return (await api.get<DataEnvelope<PatecSummary>>("/patecs/summary", { province_id: provinceId })).data;
  },

  async regions(): Promise<PatecRegionCounts> {
    return (await api.get<DataEnvelope<PatecRegionCounts>>("/patecs/regions")).data;
  },

  async assign(patecId: string, target: PatecAssignTarget, seasonId?: string | null): Promise<PatecAssignResult> {
    return (await api.post<DataEnvelope<PatecAssignResult>>(`/patecs/${patecId}/farmers`, {
      ...target,
      season_id: seasonId ?? null,
    })).data;
  },

  async distribute(params: { province_id?: string | null; season_id?: string | null }): Promise<PatecDistributeResult> {
    return (await api.post<DataEnvelope<PatecDistributeResult>>("/patecs/distribute", params)).data;
  },

  /** Substitui o conjunto de PATECs do agricultor. */
  async syncFarmer(farmerId: string, patecIds: string[], seasonId?: string | null): Promise<ApiFarmer> {
    return (await api.put<DataEnvelope<ApiFarmer>>(`/farmers/${farmerId}/patecs`, {
      patec_ids: patecIds,
      season_id: seasonId ?? null,
    })).data;
  },

  async items(patecId: string): Promise<ApiPatecItem[]> {
    return (await api.get<DataEnvelope<ApiPatecItem[]>>(`/patecs/${patecId}/items`)).data;
  },

  async createItem(patecId: string, payload: PatecItemPayload): Promise<ApiPatecItem> {
    return (await api.post<DataEnvelope<ApiPatecItem>>(`/patecs/${patecId}/items`, payload)).data;
  },

  async updateItem(itemId: string, payload: PatecItemPayload): Promise<ApiPatecItem> {
    return (await api.patch<DataEnvelope<ApiPatecItem>>(`/patec-items/${itemId}`, payload)).data;
  },

  removeItem(itemId: string): Promise<void> {
    return api.delete(`/patec-items/${itemId}`);
  },
};

export const seasonsApi = {
  async list(): Promise<ApiSeason[]> {
    return (await api.get<DataEnvelope<ApiSeason[]>>("/agricultural-seasons")).data;
  },

  async create(payload: SeasonPayload): Promise<ApiSeason> {
    return (await api.post<DataEnvelope<ApiSeason>>("/agricultural-seasons", payload)).data;
  },

  async update(id: string, payload: SeasonPayload): Promise<ApiSeason> {
    return (await api.patch<DataEnvelope<ApiSeason>>(`/agricultural-seasons/${id}`, payload)).data;
  },

  remove(id: string): Promise<void> {
    return api.delete(`/agricultural-seasons/${id}`);
  },
};
