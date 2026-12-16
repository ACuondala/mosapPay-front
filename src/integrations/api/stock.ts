import { api, type PaginatedResponse } from "./client";

/**
 * Stock (MOSAP3Pay). O backoffice só consulta: os produtos das empresas
 * aprovadas, os movimentos e a análise. As entradas, saídas e
 * acertos são feitos pelo fornecedor, no portal; a API calcula o estado e
 * os totais.
 */

export const STOCK_STATUSES = ["sem_stock", "baixo", "normal"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  sem_stock: "Sem stock",
  baixo: "Stock baixo",
  normal: "Normal",
};

/** Tipos que o fornecedor regista à mão (a venda vem do POS). */
export const MANUAL_MOVEMENT_TYPES = ["entrada", "saida", "ajuste"] as const;
export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];
export type MovementType = ManualMovementType | "venda";
export const MOVEMENT_TYPES = ["entrada", "saida", "ajuste", "venda"] as const satisfies readonly MovementType[];

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  entrada: "Entrada",
  saida: "Saída",
  ajuste: "Acerto de inventário",
  venda: "Venda",
};

export interface ApiStockItem {
  id: string;
  name: string;
  unit: string;
  price: number;
  stock: number;
  min_stock: number;
  stock_status: StockStatus;
  status: string;
  patec_code: string | null;
  category: { id: string; name: string } | null;
  supplier: { id: string; name: string; province: string | null };
}

export interface StockSummary {
  products: number;
  out_of_stock: number;
  low_stock: number;
  suppliers: number;
}

export interface ApiStockMovement {
  id: string;
  type: MovementType;
  type_label: string;
  /** Variação com sinal (+ entrada, - saída). */
  quantity: number;
  stock_before: number;
  stock_after: number;
  reason: string | null;
  user: { id: string; name: string } | null;
  /** Só na listagem geral (GET /stock/movements). */
  product?: { id: string; name: string; unit: string };
  supplier?: { id: string; name: string };
  created_at: string;
}

export interface MovementTypeTotal {
  type: MovementType;
  label: string;
  count: number;
  /** Soma das quantidades (sem sinal); mistura unidades. */
  quantity: number;
}

export interface MovementFilters {
  supplier_id?: string;
  product_id?: string;
  type?: MovementType;
  search?: string;
  /** AAAA-MM-DD */
  date_from?: string;
  date_to?: string;
  page?: number;
  per_page?: number;
}

export type MovementPage = PaginatedResponse<ApiStockMovement> & {
  meta: PaginatedResponse<ApiStockMovement>["meta"] & { by_type: MovementTypeTotal[] };
};

export const ANALYSIS_DAYS = [7, 30, 90, 365] as const;
export type AnalysisDays = (typeof ANALYSIS_DAYS)[number];

export interface StockAnalysis {
  days: AnalysisDays;
  inventory: StockSummary & { stock_value: number };
  by_supplier: Array<{ id: string; name: string; products: number; stock_value: number; out_of_stock: number; low_stock: number }>;
  by_category: Array<{ id: string | null; name: string; products: number; stock_value: number }>;
  movements_by_type: MovementTypeTotal[];
  /** Número de movimentos por dia e tipo. */
  timeline: Array<{ date: string } & Record<MovementType, number>>;
  top_products: Array<{ id: string; name: string; unit: string; supplier: string; movements: number; quantity_in: number; quantity_out: number }>;
}

export interface StockFilters {
  search?: string;
  supplier_id?: string;
  product_category_id?: string;
  stock_status?: StockStatus;
  page?: number;
  per_page?: number;
}

export type StockPage = PaginatedResponse<ApiStockItem> & { meta: PaginatedResponse<ApiStockItem>["meta"] & { summary: StockSummary } };

export const stockApi = {
  list(filters: StockFilters): Promise<StockPage> {
    return api.get<StockPage>("/stock", { ...filters });
  },

  /** Movimentos de todas as empresas aprovadas, com totais por tipo. */
  ledger(filters: MovementFilters): Promise<MovementPage> {
    return api.get<MovementPage>("/stock/movements", { ...filters });
  },

  async analysis(filters: { supplier_id?: string; product_category_id?: string; days?: AnalysisDays }): Promise<StockAnalysis> {
    return (await api.get<{ data: StockAnalysis }>("/stock/analysis", { ...filters })).data;
  },

  movements(productId: string, page = 1): Promise<PaginatedResponse<ApiStockMovement>> {
    return api.get<PaginatedResponse<ApiStockMovement>>(`/stock/${productId}/movements`, { page });
  },
};
