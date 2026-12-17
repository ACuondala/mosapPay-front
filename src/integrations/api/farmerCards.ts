import { api } from "./client";

export type FarmerCardStatus = "Gerado" | "Impresso" | "Entregue" | "Revogado";

export interface FarmerCardItem {
  id: string;
  farmer_id: string;
  farmer_code: string | null;
  farmer_name: string | null;
  province: string | null;
  card_token: string;
  status: FarmerCardStatus;
  generated_at: string | null;
  printed_at: string | null;
  delivered_at: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
}

/** Dados do cartão impresso (frente e verso). photo_url é um URL da API (precisa do token). */
export interface FarmerCardPrint {
  farmer_id: string;
  card_id: string;
  card_token: string;
  card_status: FarmerCardStatus;
  code: string;
  full_name: string;
  photo_url: string | null;
  province: string | null;
  municipality: string | null;
  school: string | null;
  gender: string | null;
  bi: string | null;
  phone: string | null;
  patec: string | null;
  status: string | null;
  valor_recebido: string;
  saldo_final: string;
  registered_by_name: string | null;
  registered_by_phone: string | null;
}

export interface FarmerCardLogItem {
  id: string;
  action: string;
  details: Record<string, unknown>;
  performed_by: string | null;
  created_at: string | null;
}

export interface FarmerCardListParams {
  search?: string;
  status?: string;
  province_id?: string;
  de?: string;
  ate?: string;
  page?: number;
  per_page?: number;
}

export interface FarmerCardList {
  data: FarmerCardItem[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
  summary: { total: number; active: number; delivered: number; revoked: number };
}

export interface CardVerification {
  farmer_name: string;
  farmer_code: string;
  status: string;
  province: string | null;
  has_credit: boolean;
  card_status: FarmerCardStatus;
  updated_at: string | null;
}

export const farmerCardsApi = {
  list: (params: FarmerCardListParams) =>
    api.get<FarmerCardList>("/farmer-cards", params as Record<string, string | number | undefined>),
  forFarmer: (farmerId: string) =>
    api.get<{ data: { card: FarmerCardItem | null; print: FarmerCardPrint | null; logs: FarmerCardLogItem[] } }>(
      `/farmers/${farmerId}/card`,
    ).then((r) => r.data),
  generate: (farmerId: string) =>
    api.post<{ data: FarmerCardItem & { print: FarmerCardPrint } }>(`/farmers/${farmerId}/card`).then((r) => r.data),
  batch: (farmerIds: string[]) =>
    api.post<{ data: FarmerCardPrint[] }>("/farmer-cards/batch", { farmer_ids: farmerIds }).then((r) => r.data),
  updateStatus: (cardId: string, status: Exclude<FarmerCardStatus, "Gerado">, reason?: string) =>
    api.patch<{ data: FarmerCardItem }>(`/farmer-cards/${cardId}`, { status, reason }).then((r) => r.data),
  regenerate: (cardId: string) =>
    api.post<{ data: FarmerCardItem & { print: FarmerCardPrint } }>(`/farmer-cards/${cardId}/regenerate`).then((r) => r.data),
  /** Todas as páginas da listagem (exportação), 100 de cada vez. */
  async listAll(params: Omit<FarmerCardListParams, "page" | "per_page">, max = 50_000): Promise<FarmerCardItem[]> {
    const all: FarmerCardItem[] = [];
    for (let page = 1; all.length < max; page++) {
      const res = await farmerCardsApi.list({ ...params, page, per_page: 100 });
      all.push(...res.data);
      if (page >= res.meta.last_page) break;
    }
    return all.slice(0, max);
  },
  verify: (token: string) =>
    api.get<{ data: CardVerification }>(`/public/farmer-cards/${encodeURIComponent(token)}`).then((r) => r.data),
};
