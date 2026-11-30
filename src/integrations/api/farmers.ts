import { api, apiFetch, getToken, type PaginatedResponse } from "./client";

/**
 * Agricultores (/api/v1/farmers). O acesso por província/ECA é aplicado pela
 * API: cada utilizador só recebe os agricultores que pode ver.
 */

export const FARMER_STATUSES = ["Pendente", "Ativo", "Validado", "Aprovado", "Suspenso"] as const;
export type FarmerStatus = (typeof FARMER_STATUSES)[number];

/** Slots de fotografia/biometria da API (POST/GET /farmers/{id}/media/{slot}). */
export const FARMER_MEDIA_SLOTS = [
  "photo_frontal", "photo_profile_left", "photo_profile_right",
  "biometric_thumb_left", "biometric_thumb_right", "biometric_index_left", "biometric_index_right",
] as const;
export type FarmerMediaSlot = (typeof FARMER_MEDIA_SLOTS)[number];

export interface ApiMunicipality {
  id: string;
  name: string;
  province_id: string;
  province?: { id: string; name: string };
}

export interface ApiPatec {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  cultures?: string[] | null;
  icon?: string;
  color_token?: string;
  legacy_number: number | null;
  is_active: boolean;
}

export interface ApiFarmer {
  id: string;
  code: string;
  full_name: string;
  bi: string | null;
  birth_date: string | null;
  gender: "M" | "F" | null;
  phone: string | null;
  status: FarmerStatus;
  sim_status: string;
  sim_status_source: string | null;
  sim_status_updated_at: string | null;
  /** Decimais em texto, ex.: "15000.00". */
  valor_recebido: string;
  total_gasto: string;
  saldo_final: string;
  /** Endereços da API (exigem o token); null sem ficheiro. */
  photos: { frontal: string | null; profile_left: string | null; profile_right: string | null };
  biometrics: { thumb_left: string | null; thumb_right: string | null; index_left: string | null; index_right: string | null };
  municipality?: ApiMunicipality;
  eca?: { id: string; name: string; province_id: string } | null;
  /** PATEC principal; `patecs` tem todos (multi-PATEC). */
  patec?: ApiPatec | null;
  patecs?: ApiPatec[];
  registered_by?: { id: string; name: string } | null;
  is_removed: boolean;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Campos do cadastro aceites em POST/PATCH. */
export interface FarmerPayload {
  code?: string;
  full_name?: string;
  bi?: string | null;
  birth_date?: string | null;
  gender?: "M" | "F" | null;
  phone?: string | null;
  municipality_id?: string;
  eca_id?: string | null;
  patec_id?: string | null;
  status?: FarmerStatus;
}

export interface FarmerFilters {
  search?: string;
  /** Código exato. */
  code?: string;
  province_id?: string;
  municipality_id?: string;
  eca_id?: string;
  /** Agricultores com este PATEC (entre todos os seus). */
  patec_id?: string;
  /** Só os que não têm nenhum PATEC. */
  without_patec?: boolean;
  status?: FarmerStatus;
  gender?: "M" | "F";
  removed?: "without" | "with" | "only";
  page?: number;
  per_page?: number;
}

interface DataEnvelope<T> {
  data: T;
}

/** A API devolve no máximo 100 por página. */
export const FARMERS_MAX_PER_PAGE = 100;

export const farmersApi = {
  list(filters: FarmerFilters = {}): Promise<PaginatedResponse<ApiFarmer>> {
    return api.get<PaginatedResponse<ApiFarmer>>("/farmers", { ...filters });
  },

  /** Todas as páginas (ex.: exportação), 100 de cada vez. */
  async listAll(filters: FarmerFilters = {}, onProgress?: (loaded: number, total: number) => void): Promise<ApiFarmer[]> {
    const rows: ApiFarmer[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const res = await farmersApi.list({ ...filters, page, per_page: FARMERS_MAX_PER_PAGE });
      rows.push(...res.data);
      lastPage = res.meta.last_page;
      onProgress?.(rows.length, res.meta.total);
      page++;
    } while (page <= lastPage);
    return rows;
  },

  async get(id: string): Promise<ApiFarmer> {
    return (await api.get<DataEnvelope<ApiFarmer>>(`/farmers/${id}`)).data;
  },

  async create(payload: FarmerPayload): Promise<ApiFarmer> {
    return (await api.post<DataEnvelope<ApiFarmer>>("/farmers", payload)).data;
  },

  async update(id: string, payload: FarmerPayload): Promise<ApiFarmer> {
    return (await api.patch<DataEnvelope<ApiFarmer>>(`/farmers/${id}`, payload)).data;
  },

  remove(id: string): Promise<void> {
    return api.delete(`/farmers/${id}`);
  },

  async restore(id: string): Promise<ApiFarmer> {
    return (await api.patch<DataEnvelope<ApiFarmer>>(`/farmers/${id}/restore`)).data;
  },

  /** Envia uma imagem (data URL da câmara ou da captura de biometria). */
  async uploadMedia(id: string, slot: FarmerMediaSlot, dataUrl: string): Promise<ApiFarmer> {
    const blob = await (await fetch(dataUrl)).blob();
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const form = new FormData();
    form.append("file", blob, `${slot}.${ext}`);
    return (await apiFetch<DataEnvelope<ApiFarmer>>(`/farmers/${id}/media/${slot}`, { method: "POST", body: form })).data;
  },

  async deleteMedia(id: string, slot: FarmerMediaSlot): Promise<ApiFarmer> {
    return (await api.delete<DataEnvelope<ApiFarmer>>(`/farmers/${id}/media/${slot}`)).data;
  },

  /**
   * As imagens exigem o token, por isso não podem ir direto num <img src>:
   * são lidas como blob. Devolve null se não existir ou não houver acesso.
   */
  async fetchMediaBlob(url: string): Promise<Blob | null> {
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? res.blob() : null;
  },

  async municipalities(provinceId?: string): Promise<ApiMunicipality[]> {
    return (await api.get<DataEnvelope<ApiMunicipality[]>>("/municipalities", { province_id: provinceId })).data;
  },

  async patecs(activeOnly = false): Promise<ApiPatec[]> {
    return (await api.get<DataEnvelope<ApiPatec[]>>("/patecs", activeOnly ? { active: 1 } : {})).data;
  },
};
