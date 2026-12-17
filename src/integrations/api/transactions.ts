import { api } from "./client";

/** Transação = parcela paga de uma venda do POS (sale_payments em estado pago). */
export interface Transaction {
  id: string;
  reference: string;
  transaction_id: string | null;
  sale_id: string;
  sale_code: string;
  installment: number;
  farmer: { id: string; code: string; name: string; province: string | null };
  farmer_code: string;
  supplier_id: string;
  empresa: string;
  products: string[];
  product: string;
  valor: number;
  method: string;
  transaction_date: string;
  created_at: string;
}

export interface TransactionFilters {
  search?: string;
  supplier_id?: string;
  product?: string;
  farmer?: string;
  farmer_code?: string;
  min?: number | null;
  max?: number | null;
  sort?: "recent" | "expensive" | "cheap";
}

export interface TopRow { product?: string; empresa?: string; total_kz: number; count: number }

export interface TransactionSummary {
  total_count: number;
  total_volume_kz: number;
  min_valor: number;
  max_valor: number;
  avg_valor: number;
  top_products: TopRow[];
  top_products_by_count: TopRow[];
  top_empresas: TopRow[];
  top_empresas_by_count: TopRow[];
}

export interface TransactionOptions {
  empresas: Array<{ id: string; name: string }>;
  products: string[];
}

export interface TransactionPage {
  data: Transaction[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
}

/** Remove filtros vazios para não os enviar na query string. */
function clean(filters: TransactionFilters & { page?: number; per_page?: number }): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== undefined && v !== null && v !== ""),
  ) as Record<string, string | number>;
}

export const transactionsApi = {
  list: (filters: TransactionFilters & { page?: number; per_page?: number }) =>
    api.get<TransactionPage>("/transactions", clean(filters)),
  summary: (filters: TransactionFilters) =>
    api.get<TransactionSummary>("/transactions/summary", clean(filters)),
  options: () => api.get<TransactionOptions>("/transactions/options"),
};
