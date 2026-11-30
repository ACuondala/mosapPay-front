import { api, apiFetch, getToken, type PaginatedResponse } from "./client";
import type { ApiFarmer } from "./farmers";

/**
 * Perfil do agricultor (/api/v1/farmers/{id}/profile) e os seus registos.
 * A API faz os cálculos (códigos, área livre, progresso, idade, totais e
 * resumo financeiro): o cliente só os mostra.
 */

export interface ProfileParcel {
  id: string;
  parcel_code: string;
  cultures: string[];
  area: number;
  used_area: number;
  remaining_area: number;
  /** Culturas da parcela ainda sem produção. */
  available_cultures: string[];
  lat: number | null;
  lon: number | null;
  status: string;
}

export interface ProfileProductionPhase {
  id: string;
  phase: string;
  phase_date: string | null;
  notes: string | null;
  tech_note: string | null;
  photos: string[];
}

export interface ProfileProduction {
  id: string;
  production_code: string;
  culture: string;
  parcel_id: string | null;
  parcel_code: string | null;
  area: number | null;
  planted_date: string | null;
  expected_harvest: string | null;
  estimated_yield: number | null;
  actual_yield: number | null;
  status: string;
  current_phase: string | null;
  /** Posição da fase atual em options.production_phases (-1 sem fase). */
  phase_index: number;
  /** 0 a 100. */
  progress: number;
  technician: string | null;
  eca: string | null;
  phases: ProfileProductionPhase[];
}

export interface ProfileLivestock {
  id: string;
  species: string;
  breed: string | null;
  quantity: number;
  male_count: number;
  female_count: number;
  young_count: number;
  pasture_area: number | null;
  infrastructure_notes: string | null;
  health_records: Array<{
    id: string; record_type: string; date: string; description: string; quantity_affected: number;
    cost: number | null; veterinarian: string | null; notes: string | null;
  }>;
  production_records: Array<{
    id: string; product_type: string; period_start: string; period_end: string; quantity: number;
    unit: string; revenue: number | null; notes: string | null;
  }>;
}

export interface ProfileDependent {
  id: string;
  name: string;
  relationship: string;
  gender: "M" | "F" | null;
  birth_date: string | null;
  age: number | null;
  education: string | null;
  occupation: string | null;
}

export interface ProfileDocument {
  id: string;
  file_name: string;
  file_type: string;
  file_type_label: string;
  file_size: number | null;
  is_image: boolean;
  is_pdf: boolean;
  /** Endereço da API (exige o token). */
  url: string;
  created_at: string;
}

export interface ProfileFinancial {
  incentives_total: number;
  incentives_count: number;
  purchases_total: number;
  purchases_count: number;
  balance: number;
  usage_percent: number;
  compliance: { status: "sem_movimentos" | "sem_compras" | "conformado" | "nao_conformado"; label: string; message: string };
}

/** Movimento financeiro (GET /farmers/{id}/movements, paginado). */
export interface FinancialMovement {
  id: string;
  date: string | null;
  type: "incentivo" | "compra" | "manual";
  description: string;
  value: number;
  status: string;
}

export interface ProfilePatec {
  id: string;
  code: string;
  name: string;
  title: string;
  description: string | null;
  items_count: number;
  groups: Array<{
    key: string;
    label: string;
    items: Array<{ id: string; name: string; subcategory: string | null; base_quantity: number | null; unit: string | null }>;
  }>;
}

export interface ProfileOptions {
  cultures: string[];
  parcel_statuses: string[];
  production_phases: string[];
  production_statuses: string[];
  relationships: string[];
  education_levels: string[];
  species: string[];
  health_types: string[];
  product_types: string[];
  units: string[];
  document_types: Array<{ value: string; label: string }>;
}

export interface FarmerProfileData {
  farmer: ApiFarmer;
  counts: { parcels: number; productions: number; livestock: number; financial: number; dependents: number; documents: number };
  parcels: ProfileParcel[];
  productions: ProfileProduction[];
  livestock: {
    items: ProfileLivestock[];
    totals: { quantity: number; male: number; female: number; young: number; species: number; pasture_area: number };
  };
  financial: ProfileFinancial;
  dependents: ProfileDependent[];
  documents: ProfileDocument[];
  patec: ProfilePatec | null;
  options: ProfileOptions;
}

export interface TimelineEvent {
  id: string;
  kind: "saldo" | "incentivo" | "documento";
  date: string;
  has_business_date: boolean;
  title: string;
  description: string | null;
  amount: number | null;
  direction: "in" | "out" | "neutral";
  source: string | null;
  changed_by: string | null;
}

export type BalanceField = "valor_recebido" | "total_gasto" | "saldo_final";

export interface FarmerTimeline {
  /** Valor atual de cada campo e a sua alteração mais recente. */
  totals: Record<BalanceField, { label: string; value: number; last_change: { source: string; date: string } | null }>;
  /** Só a página pedida (filtrada por tipo). */
  events: TimelineEvent[];
  /** Por tipo, sobre todos os eventos (sem filtro nem paginação). */
  counts: Partial<Record<TimelineEvent["kind"], number>>;
}

export interface FarmerTimelinePage {
  data: FarmerTimeline;
  meta: PaginatedResponse<unknown>["meta"];
}

export interface FinancePageParams {
  page?: number;
  per_page?: number;
}

export interface ParcelPayload {
  cultures?: string[];
  area?: number | string;
  lat?: number | string | null;
  lon?: number | string | null;
  status?: string;
}

export interface ProductionPayload {
  parcel_id?: string | null;
  culture?: string;
  area?: number | string | null;
  planted_date?: string | null;
  expected_harvest?: string | null;
  estimated_yield?: number | string | null;
  actual_yield?: number | string | null;
  current_phase?: string;
  status?: string;
  technician?: string | null;
  notes?: string | null;
}

export interface DependentPayload {
  name?: string;
  relationship?: string;
  gender?: "M" | "F" | null;
  birth_date?: string | null;
  education?: string | null;
  occupation?: string | null;
}

export interface LivestockPayload {
  species?: string;
  breed?: string | null;
  quantity?: number;
  male_count?: number;
  female_count?: number;
  young_count?: number;
  pasture_area?: number | string | null;
  infrastructure_notes?: string | null;
}

export interface LivestockHealthPayload {
  record_type: string;
  date: string;
  description: string;
  quantity_affected: number;
  cost?: number | null;
  veterinarian?: string | null;
  notes?: string | null;
}

export interface LivestockProductionPayload {
  product_type: string;
  quantity: number;
  unit: string;
  period_start: string;
  period_end: string;
  revenue?: number | null;
  notes?: string | null;
}

type IdResponse = { data: { id: string } };

/** Parcela da listagem geral (/farmer-parcels). */
export interface ParcelListItem {
  id: string;
  parcel_code: string;
  cultures: string[];
  area: number;
  lat: number | null;
  lon: number | null;
  status: string;
  farmer: { id: string; code: string; full_name: string; province: string | null; municipality: string | null } | null;
  created_at: string;
}

export interface ParcelListResponse {
  data: ParcelListItem[];
  meta: { current_page: number; last_page: number; per_page: number; total: number; from: number | null; to: number | null };
  /** Totais de todas as parcelas visíveis (sem os filtros). */
  summary: { total: number; total_area: number; verified: number; cultures: number };
}

/** Produção na listagem geral (/farmer-productions). */
export interface ProductionListItem {
  id: string;
  production_code: string;
  culture: string;
  parcel_id: string | null;
  parcel_code: string | null;
  area: number | null;
  planted_date: string | null;
  expected_harvest: string | null;
  estimated_yield: number | null;
  actual_yield: number | null;
  status: string;
  current_phase: string | null;
  progress: number;
  farmer: ParcelListItem["farmer"];
  created_at: string;
}

export interface ProductionListResponse {
  data: ProductionListItem[];
  meta: ParcelListResponse["meta"];
  /** Totais de toda a produção visível (sem os filtros). */
  summary: {
    total: number;
    harvested: number;
    harvested_percent: number;
    growing: number;
    cultures: string[];
    by_culture: Array<{ culture: string; estimated: number; actual: number }>;
  };
}

export const PRODUCTION_STATUSES = ["Semeada", "Em Crescimento", "Em Floração", "Colhida"] as const;

export const productionsApi = {
  list: (filters: { search?: string; culture?: string; status?: string; page?: number; per_page?: number }) =>
    api.get<ProductionListResponse>("/farmer-productions", filters),
  /** Parcelas do agricultor, com a área livre e as culturas ainda sem produção. */
  async farmerParcels(farmerId: string): Promise<ProfileParcel[]> {
    return (await api.get<{ data: ProfileParcel[] }>(`/farmers/${farmerId}/parcels`)).data;
  },
};

export const PARCEL_STATUSES = ["Pendente", "Verificada", "Rejeitada"] as const;
export const PARCEL_CULTURES = ["Milho", "Feijão", "Mandioca", "Soja", "Amendoim", "Batata Doce", "Massango", "Massambala", "Arroz", "Sorgo", "Gergelim"] as const;

export const parcelsApi = {
  list: (filters: { search?: string; status?: string; page?: number; per_page?: number }) =>
    api.get<ParcelListResponse>("/farmer-parcels", filters),
  async map(): Promise<ParcelListItem[]> {
    return (await api.get<{ data: ParcelListItem[] }>("/farmer-parcels/map")).data;
  },
};

export const farmerProfileApi = {
  async get(farmerId: string): Promise<FarmerProfileData> {
    return (await api.get<{ data: FarmerProfileData }>(`/farmers/${farmerId}/profile`)).data;
  },

  /** Linha temporal paginada e filtrada por tipo na API (em cache no servidor). */
  timeline(farmerId: string, params: FinancePageParams & { kinds?: TimelineEvent["kind"][] } = {}): Promise<FarmerTimelinePage> {
    const { kinds, ...rest } = params;
    return api.get<FarmerTimelinePage>(`/farmers/${farmerId}/timeline`, { ...rest, kinds: kinds?.join(",") });
  },

  /** Movimentos financeiros paginados na API (em cache no servidor). */
  movements(farmerId: string, params: FinancePageParams = {}): Promise<PaginatedResponse<FinancialMovement>> {
    return api.get<PaginatedResponse<FinancialMovement>>(`/farmers/${farmerId}/movements`, { ...params });
  },

  createParcel: (farmerId: string, p: ParcelPayload) => api.post<IdResponse>(`/farmers/${farmerId}/parcels`, p),
  updateParcel: (id: string, p: ParcelPayload) => api.patch<IdResponse>(`/farmer-parcels/${id}`, p),
  deleteParcel: (id: string) => api.delete(`/farmer-parcels/${id}`),

  createProduction: (farmerId: string, p: ProductionPayload) => api.post<IdResponse>(`/farmers/${farmerId}/productions`, p),
  updateProduction: (id: string, p: ProductionPayload) => api.patch<IdResponse>(`/farmer-productions/${id}`, p),
  deleteProduction: (id: string) => api.delete(`/farmer-productions/${id}`),
  addProductionPhase: (id: string, p: { phase: string; phase_date?: string | null; notes?: string | null; tech_note?: string | null }) =>
    api.post<IdResponse>(`/farmer-productions/${id}/phases`, p),

  createDependent: (farmerId: string, p: DependentPayload) => api.post<IdResponse>(`/farmers/${farmerId}/dependents`, p),
  updateDependent: (id: string, p: DependentPayload) => api.patch<IdResponse>(`/farmer-dependents/${id}`, p),
  deleteDependent: (id: string) => api.delete(`/farmer-dependents/${id}`),

  createLivestock: (farmerId: string, p: LivestockPayload) => api.post<IdResponse>(`/farmers/${farmerId}/livestock`, p),
  updateLivestock: (id: string, p: LivestockPayload) => api.patch<IdResponse>(`/livestock/${id}`, p),
  deleteLivestock: (id: string) => api.delete(`/livestock/${id}`),
  addLivestockHealth: (id: string, p: LivestockHealthPayload) => api.post<IdResponse>(`/livestock/${id}/health`, p),
  addLivestockProduction: (id: string, p: LivestockProductionPayload) => api.post<IdResponse>(`/livestock/${id}/production`, p),
  updateLivestockHealth: (recordId: string, p: Partial<LivestockHealthPayload>) => api.patch<IdResponse>(`/livestock-health/${recordId}`, p),
  deleteLivestockHealth: (recordId: string) => api.delete(`/livestock-health/${recordId}`),
  updateLivestockProduction: (recordId: string, p: Partial<LivestockProductionPayload>) => api.patch<IdResponse>(`/livestock-production/${recordId}`, p),
  deleteLivestockProduction: (recordId: string) => api.delete(`/livestock-production/${recordId}`),

  async uploadDocument(farmerId: string, file: File, fileType: string): Promise<ProfileDocument> {
    const form = new FormData();
    form.append("file", file);
    form.append("file_type", fileType);
    return (await apiFetch<{ data: ProfileDocument }>(`/farmers/${farmerId}/documents`, { method: "POST", body: form })).data;
  },
  deleteDocument: (id: string) => api.delete(`/farmer-documents/${id}`),

  /** Os ficheiros exigem o token: são lidos como blob. Null se falhar. */
  async fetchFile(url: string): Promise<Blob | null> {
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? res.blob() : null;
  },
};
