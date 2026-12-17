import { api } from "@/integrations/api/client";

/**
 * Contrato dos relatórios MOSAP3Pay (vendas POS, notas de crédito e IVA/AGT).
 *
 * Implementado na API (Mosap3PayReportController, requer `reports.view`).
 * Todos os cálculos (agregação, período de comparação, variações, análise
 * automática) são do servidor; o front só mostra e exporta. Contam as vendas
 * pendentes, parciais e pagas; os documentos fiscais pela data do documento.
 *
 *   GET /mosap3pay/reports/filters  → Mosap3PayReportFilterOptions
 *   GET /mosap3pay/reports?…        → Mosap3PayReport
 *
 * Parâmetros do relatório:
 *   year (obrigatório se não houver date_from/date_to), period (all|q1..q4|m1..m12),
 *   date_from, date_to (Y-m-d; substituem year/period),
 *   compare (previous_period|previous_year|none),
 *   supplier_id, province_id, eca_id.
 */

export type ReportValueFormat = "kz" | "int" | "pct" | "decimal";

export type ReportPeriod = "all" | "q1" | "q2" | "q3" | "q4" | `m${number}`;

export type ReportCompare = "previous_period" | "previous_year" | "none";

export interface Mosap3PayReportParams {
  year?: number;
  period?: ReportPeriod;
  date_from?: string;
  date_to?: string;
  compare: ReportCompare;
  supplier_id?: string;
  province_id?: string;
  eca_id?: string;
}

export interface Mosap3PayReportFilterOptions {
  /** Anos com vendas (mais recente primeiro). */
  years: number[];
  suppliers: { id: string; name: string; province_id: string | null }[];
  provinces: { id: string; name: string }[];
  ecas: { id: string; name: string; province_id: string }[];
}

export interface ReportPeriodInfo {
  label: string;
  from: string;
  to: string;
}

export interface ReportKpi {
  key:
    | "gross_revenue"
    | "credit_notes"
    | "net_revenue"
    | "iva"
    | "sales_count"
    | "unique_farmers"
    | "avg_ticket"
    | string;
  label: string;
  value: number;
  /** Valor no período de comparação (null sem comparação). */
  previous: number | null;
  /** Variação % face ao período de comparação (null se não houver base). */
  change_pct: number | null;
  format: ReportValueFormat;
  /** Subir é bom (receita) ou mau (notas de crédito)? */
  higher_is_better: boolean;
  hint?: string | null;
}

export interface ReportInsight {
  level: "info" | "warning" | "success";
  title: string;
  text: string;
}

export interface ReportTimelinePoint {
  /** Rótulo do intervalo (mês, semana ou dia, conforme o período). */
  label: string;
  revenue: number;
  previous_revenue: number | null;
  credit_notes: number;
  iva: number;
  sales: number;
}

export interface ReportShare {
  key: string;
  label: string;
  total: number;
  count: number;
  share_pct: number;
}

export interface ReportRegionRow {
  province_id: string;
  province: string;
  revenue: number;
  sales: number;
  farmers: number;
  suppliers: number;
  share_pct: number;
  change_pct: number | null;
}

export interface ReportProductRow {
  name: string;
  category: string | null;
  quantity: number;
  unit: string | null;
  total: number;
  share_pct: number;
  change_pct: number | null;
}

export interface ReportFarmerRow {
  code: string;
  name: string;
  province: string | null;
  sales: number;
  total: number;
}

export interface ReportSupplierRow {
  id: string;
  name: string;
  nif: string | null;
  province: string | null;
  sales: number;
  revenue: number;
  credit_notes: number;
  net: number;
  share_pct: number;
  change_pct: number | null;
}

export interface ReportIvaRow {
  /** Taxa de IVA (%) ou código de isenção (ex.: "M11"). */
  rate: string;
  base: number;
  iva: number;
  total: number;
  lines: number;
}

export interface Mosap3PayReport {
  generated_at: string;
  generated_by: string;
  period: ReportPeriodInfo;
  compare_period: ReportPeriodInfo | null;
  /** Filtros aplicados, já em texto (ex.: "Província: Huambo"). */
  filters: string[];
  kpis: ReportKpi[];
  sales_status: { paid: number; pending: number; cancelled: number };
  insights: ReportInsight[];
  timeline: ReportTimelinePoint[];
  payment_methods: ReportShare[];
  categories: ReportShare[];
  regions: ReportRegionRow[];
  rankings: {
    products: ReportProductRow[];
    farmers: ReportFarmerRow[];
    suppliers: ReportSupplierRow[];
  };
  agt: {
    iva_by_rate: ReportIvaRow[];
    taxable_base: number;
    iva_total: number;
    credit_notes_iva: number;
    iva_due: number;
    invoices: number;
    credit_notes: number;
    /** Documentos ainda não comunicados/validados na AGT. */
    pending_agt: number;
    notes: string[];
  };
}

const clean = (params: Mosap3PayReportParams) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")) as Record<string, string | number>;

export const mosap3payReportsApi = {
  filters: async () => (await api.get<{ data: Mosap3PayReportFilterOptions }>("/mosap3pay/reports/filters")).data,
  report: async (params: Mosap3PayReportParams) =>
    (await api.get<{ data: Mosap3PayReport }>("/mosap3pay/reports", clean(params))).data,
};
