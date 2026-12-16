import { api, type PaginatedResponse } from "./client";

/**
 * Escolas de Campo (ECAs): /api/v1/ecas. A API só devolve as ECAs que o
 * utilizador pode ver (as das suas províncias/ECAs) e exige `ecas.view`.
 */

interface DataEnvelope<T> {
  data: T;
}

export const ECA_STATUSES = ["active", "inactive"] as const;
export type EcaStatus = (typeof ECA_STATUSES)[number];

export const ECA_STATUS_LABELS: Record<EcaStatus, string> = {
  active: "Ativa",
  inactive: "Inativa",
};

export interface ApiEca {
  id: string;
  name: string;
  province_id: string | null;
  municipality_id: string | null;
  village: string | null;
  status: EcaStatus;
  technician: string | null;
  technician_phone: string | null;
  total_area: number | null;
  /** Agricultores inscritos na ECA (vem na listagem e no detalhe). */
  total_farmers?: number;
  active_cycles: number;
  municipality?: {
    id: string;
    name: string;
    province_id: string;
    province?: { id: string; name: string; slug: string | null };
  };
  created_at: string | null;
  updated_at: string | null;
}

export interface EcaProvinceSummary {
  id: string;
  name: string;
  slug: string | null;
  capital: string | null;
  ecas: number;
  active: number;
  inactive: number;
  farmers: number;
}

export interface EcaSummary {
  total: number;
  active: number;
  inactive: number;
  farmers: number;
  provinces_with_ecas: number;
  provinces: EcaProvinceSummary[];
}

export interface EcaMunicipalitySummary {
  id: string;
  name: string;
  ecas: number;
  active: number;
  inactive: number;
  farmers: number;
}

/** GET /ecas/provinces/{slug}. `finance` é null sem a permissão farmers.view. */
export interface EcaProvinceOverview {
  province: { id: string; name: string; slug: string | null; capital: string | null };
  totals: {
    ecas: number;
    active: number;
    inactive: number;
    farmers: number;
    municipalities: number;
    municipalities_with_ecas: number;
  };
  municipalities: EcaMunicipalitySummary[];
  finance: {
    received: number;
    spent: number;
    balance: number;
    beneficiaries: number;
    farmers: number;
    utilization_pct: number;
  } | null;
}

export interface EcaFilters {
  search?: string;
  province_id?: string;
  municipality_id?: string;
  status?: EcaStatus;
  per_page?: number;
  page?: number;
}

export const PRODUCTION_PHASES = ["Preparação", "Sementeira", "Crescimento", "Floração", "Colheita", "Pós-Colheita"] as const;
export type ProductionPhase = (typeof PRODUCTION_PHASES)[number];

export const PARCEL_CULTURES = [
  "Milho", "Feijão", "Mandioca", "Soja", "Amendoim", "Batata Doce",
  "Massango", "Massambala", "Arroz", "Sorgo", "Gergelim",
] as const;

export const ISSUE_TYPES = [
  "Pragas", "Doenças", "Seca", "Inundação", "Ervas daninhas", "Solo pobre",
  "Danos por animais", "Danos por vento", "Perda total", "Qualidade das sementes", "Outro",
] as const;

export const ISSUE_SEVERITIES = ["Baixa", "Média", "Alta", "Crítica"] as const;

export const TRACKING_STATUSES = ["no_prazo", "atrasado", "concluido", "sem_producao"] as const;
export type TrackingStatus = (typeof TRACKING_STATUSES)[number];

export const TRACKING_LABELS: Record<TrackingStatus, string> = {
  no_prazo: "No prazo",
  atrasado: "Atrasado",
  concluido: "Concluído",
  sem_producao: "Sem produção",
};

export interface EcaFinance {
  received: number;
  spent: number;
  balance: number;
  beneficiaries: number;
  farmers: number;
  utilization_pct: number;
}

/** GET /ecas/{id}: totais calculados na API a partir dos agricultores inscritos. */
export interface EcaStats {
  farmers: { total: number; women: number; men: number; with_patec: number };
  parcels: { total: number; area: number };
  tracking: Record<TrackingStatus, number>;
  phases: { phase: ProductionPhase; farmers: number }[];
  cultures: { culture: string; farmers: number }[];
  active_cycles: number;
  logs: number;
  issues: number;
  visits_this_month: number;
  visits: { date: string; records: number; farmers: number; issues: number }[];
  finance: EcaFinance | null;
}

export interface EcaDetail {
  data: ApiEca & { municipality?: ApiEca["municipality"] };
  stats: EcaStats;
}

export interface EcaParcel {
  id: string;
  code: string;
  cultures: string[];
  area: number;
  lat: number | null;
  lon: number | null;
  status: string;
}

export interface EcaFarmer {
  id: string;
  code: string;
  full_name: string;
  gender: string | null;
  phone: string | null;
  status: string;
  patec: { id: string; code: string; name: string } | null;
  parcels: EcaParcel[];
  area: number;
  production: {
    id: string;
    code: string;
    parcel_id: string | null;
    culture: string;
    area: number | null;
    current_phase: ProductionPhase;
    progress: number;
    status: string;
    planted_date: string | null;
    expected_harvest: string | null;
    last_phase_date: string | null;
  } | null;
  tracking: TrackingStatus;
  visits: number;
  last_note: string | null;
}

export interface EcaLog {
  id: string;
  phase: ProductionPhase;
  phase_date: string | null;
  notes: string | null;
  tech_note: string | null;
  issue_type: string | null;
  issue_severity: string | null;
  farmer: { id: string; code: string; full_name: string } | null;
  production: { id: string; code: string; culture: string } | null;
  parcel_code: string | null;
  recorded_by: string | null;
  created_at: string | null;
}

export interface EcaPhaseInput {
  parcel_id?: string;
  new_parcel?: { area: number; cultures: string[]; lat?: number; lon?: number };
  culture?: string;
  phase: ProductionPhase;
  phase_date: string;
  notes: string;
  tech_note?: string;
  issue_type?: string;
  issue_severity?: string;
  issue_description?: string;
}

export interface EcaIssueInput {
  issue_type: string;
  issue_severity: string;
  description: string;
  affected_area?: string;
  action_taken?: string;
  needs_support?: boolean;
}

export const ECAS_KEY = ["ecas"] as const;

export const ecasApi = {
  list(filters: EcaFilters = {}): Promise<PaginatedResponse<ApiEca>> {
    return api.get<PaginatedResponse<ApiEca>>("/ecas", { ...filters });
  },

  async summary(): Promise<EcaSummary> {
    return (await api.get<DataEnvelope<EcaSummary>>("/ecas/summary")).data;
  },

  show(id: string): Promise<EcaDetail> {
    return api.get<EcaDetail>(`/ecas/${encodeURIComponent(id)}`);
  },

  farmers(
    id: string,
    filters: { search?: string; tracking?: TrackingStatus; page?: number; per_page?: number } = {},
  ): Promise<PaginatedResponse<EcaFarmer>> {
    return api.get<PaginatedResponse<EcaFarmer>>(`/ecas/${encodeURIComponent(id)}/farmers`, { ...filters });
  },

  logs(id: string, filters: { issues_only?: boolean; page?: number; per_page?: number } = {}): Promise<PaginatedResponse<EcaLog>> {
    return api.get<PaginatedResponse<EcaLog>>(`/ecas/${encodeURIComponent(id)}/logs`, {
      ...filters,
      issues_only: filters.issues_only ? 1 : undefined,
    });
  },

  async recordPhase(id: string, farmerId: string, input: EcaPhaseInput): Promise<EcaLog> {
    return (await api.post<DataEnvelope<EcaLog>>(`/ecas/${id}/farmers/${farmerId}/phases`, input)).data;
  },

  async reportIssue(id: string, farmerId: string, input: EcaIssueInput): Promise<EcaLog> {
    return (await api.post<DataEnvelope<EcaLog>>(`/ecas/${id}/farmers/${farmerId}/issues`, input)).data;
  },

  async province(slug: string): Promise<EcaProvinceOverview> {
    return (await api.get<DataEnvelope<EcaProvinceOverview>>(`/ecas/provinces/${encodeURIComponent(slug)}`)).data;
  },
};
