import { api, type PaginatedResponse } from "./client";

/** Mesma lista que FarmerIncentive::STATUSES na API. */
export const INCENTIVE_STATUSES = ["Ativo", "Pendente", "Processando", "Pago", "Rejeitado"] as const;
export type IncentiveStatus = (typeof INCENTIVE_STATUSES)[number];

export interface ApiIncentive {
  id: string;
  incentive_code: string;
  type: string;
  amount: number;
  method: string | null;
  incentive_date: string | null;
  status: IncentiveStatus;
  farmer: {
    id: string;
    code: string;
    full_name: string;
    phone: string | null;
    province: string | null;
    eca: string | null;
  } | null;
  created_at: string;
}

export interface IncentiveSummary {
  total_distributed: number;
  total_paid: number;
  total_remaining: number;
  pending_count: number;
  count: number;
  /** Valor pago por província / ECA, do maior para o menor. */
  by_province: Array<{ name: string; value: number }>;
  by_eca: Array<{ name: string; value: number }>;
}

export type IncentiveListResponse = PaginatedResponse<ApiIncentive> & { summary: IncentiveSummary };

export interface IncentivePayload {
  farmer_id: string;
  /** Aceita "15000", "15000.50" ou "15.000,50". */
  amount: string | number;
  method?: string;
  type?: string;
  incentive_date?: string;
  status?: IncentiveStatus;
}

export interface BatchFarmer {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
}

/** Linha do ficheiro Bulk Payment, tal como foi lida. */
export interface BatchFileRow {
  phone: string;
  amount: string;
  comment?: string;
}

export interface BatchRowResult {
  index: number;
  phone: string;
  amount: number | null;
  raw_amount: string;
  comment: string | null;
  farmer: BatchFarmer | null;
  valid: boolean;
  errors: string[];
}

/** Âmbito (ECA ou província) e, ou o valor manual, ou as linhas do ficheiro. */
export interface BatchPayload {
  eca_id?: string;
  province_id?: string;
  amount?: string;
  exclude_farmer_ids?: string[];
  rows?: BatchFileRow[];
}

export interface BatchPreview {
  farmers: BatchFarmer[];
  rows: BatchRowResult[] | null;
  summary: { farmers_count: number; selected_count: number; invalid_count: number; total_amount: number };
}

export interface BatchResult {
  created: number;
  total_amount: number;
  skipped: BatchRowResult[];
}

export interface ReceivedImportRow {
  index: number;
  phone: string;
  amount: number | null;
  raw_amount: string;
  farmer: { id: string; code: string; full_name: string } | null;
  valid: boolean;
  errors: string[];
}

export interface ReceivedImportFarmer {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
  old_received: number;
  new_received: number;
  new_balance: number;
}

export interface ReceivedImportPreview {
  rows: ReceivedImportRow[];
  farmers: ReceivedImportFarmer[];
  summary: { rows_count: number; valid_count: number; invalid_count: number; farmers_count: number; total_amount: number };
}

export interface ReceivedImportResult {
  updated: number;
  total_amount: number;
  skipped: ReceivedImportRow[];
}

export const incentivesApi = {
  list(filters: { search?: string; status?: string; page?: number; per_page?: number }): Promise<IncentiveListResponse> {
    return api.get<IncentiveListResponse>("/farmer-incentives", filters);
  },

  async create(payload: IncentivePayload): Promise<ApiIncentive> {
    return (await api.post<{ data: ApiIncentive }>("/farmer-incentives", payload)).data;
  },

  async updateStatus(id: string, status: IncentiveStatus): Promise<ApiIncentive> {
    return (await api.patch<{ data: ApiIncentive }>(`/farmer-incentives/${id}`, { status })).data;
  },

  /** Não grava: agricultores elegíveis do âmbito e validação das linhas. */
  async previewBatch(payload: BatchPayload): Promise<BatchPreview> {
    return (await api.post<{ data: BatchPreview }>("/farmer-incentives/batch/preview", payload)).data;
  },

  /** Cria tudo numa transação; as linhas inválidas vêm em `skipped`. */
  async createBatch(payload: BatchPayload): Promise<BatchResult> {
    return (await api.post<{ data: BatchResult }>("/farmer-incentives/batch", payload)).data;
  },

  /** Não grava: associa cada linha (telefone, valor) a um agricultor e mostra o valor actual e o novo. */
  async previewReceivedImport(rows: { phone: string; amount: string }[]): Promise<ReceivedImportPreview> {
    return (await api.post<{ data: ReceivedImportPreview }>("/farmers/received-import/preview", { rows })).data;
  },

  /** Define o valor recebido de cada agricultor associado (numa transação, com histórico de saldo). */
  async importReceived(rows: { phone: string; amount: string }[]): Promise<ReceivedImportResult> {
    return (await api.post<{ data: ReceivedImportResult }>("/farmers/received-import", { rows })).data;
  },
};
