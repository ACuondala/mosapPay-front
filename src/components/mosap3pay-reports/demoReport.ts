import type { Mosap3PayReport, Mosap3PayReportFilterOptions } from "@/integrations/api/mosap3payReports";

/**
 * Dados FICTÍCIOS, só para pré-visualizar o desenho da página enquanto a API
 * de vendas não existe. A página mostra-os com um aviso bem visível e não
 * permite exportá-los.
 */
export const DEMO_FILTERS: Mosap3PayReportFilterOptions = {
  years: [2026, 2025],
  suppliers: [
    { id: "demo-s1", name: "Fornecedor Exemplo A", province_id: "demo-p1" },
    { id: "demo-s2", name: "Fornecedor Exemplo B", province_id: "demo-p2" },
  ],
  provinces: [
    { id: "demo-p1", name: "Província Exemplo 1" },
    { id: "demo-p2", name: "Província Exemplo 2" },
  ],
  ecas: [{ id: "demo-e1", name: "ECA Exemplo", province_id: "demo-p1" }],
};

const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export const DEMO_REPORT: Mosap3PayReport = {
  generated_at: new Date().toISOString(),
  generated_by: "Pré-visualização",
  period: { label: "Ano 2026 (exemplo)", from: "2026-01-01", to: "2026-12-31" },
  compare_period: { label: "Ano 2025 (exemplo)", from: "2025-01-01", to: "2025-12-31" },
  filters: [],
  kpis: [
    { key: "gross_revenue", label: "Receita bruta", value: 48_500_000, previous: 39_800_000, change_pct: 21.9, format: "kz", higher_is_better: true },
    { key: "credit_notes", label: "Notas de crédito", value: 1_250_000, previous: 600_000, change_pct: 108.3, format: "kz", higher_is_better: false, hint: "12 NC emitidas" },
    { key: "net_revenue", label: "Receita líquida", value: 47_250_000, previous: 39_200_000, change_pct: 20.5, format: "kz", higher_is_better: true },
    { key: "iva", label: "IVA liquidado", value: 5_950_000, previous: 4_880_000, change_pct: 21.9, format: "kz", higher_is_better: true },
    { key: "sales_count", label: "Vendas", value: 1_840, previous: 1_610, change_pct: 14.3, format: "int", higher_is_better: true },
    { key: "unique_farmers", label: "Produtores", value: 1_120, previous: 980, change_pct: 14.3, format: "int", higher_is_better: true },
    { key: "avg_ticket", label: "Ticket médio", value: 26_359, previous: 24_720, change_pct: 6.6, format: "kz", higher_is_better: true },
  ],
  sales_status: { paid: 1_790, pending: 42, cancelled: 8 },
  insights: [
    { level: "success", title: "Crescimento", text: "A receita líquida cresceu 20,5% face ao ano anterior (exemplo)." },
    { level: "warning", title: "Notas de crédito", text: "As notas de crédito duplicaram e representam 2,6% da receita (exemplo)." },
    { level: "info", title: "Concentração", text: "Os 2 maiores fornecedores fazem 64% das vendas (exemplo)." },
  ],
  timeline: months.map((label, i) => ({
    label,
    revenue: 2_800_000 + i * 220_000,
    previous_revenue: 2_400_000 + i * 180_000,
    credit_notes: i % 4 === 0 ? 250_000 : 50_000,
    iva: (2_800_000 + i * 220_000) * 0.1228,
    sales: 120 + i * 6,
  })),
  payment_methods: [
    { key: "saldo", label: "Saldo do incentivo", total: 41_000_000, count: 1_560, share_pct: 84.5 },
    { key: "unitel_money", label: "Unitel Money", total: 6_200_000, count: 230, share_pct: 12.8 },
    { key: "numerario", label: "Numerário", total: 1_300_000, count: 50, share_pct: 2.7 },
  ],
  categories: [
    { key: "insumos", label: "Insumos", total: 25_000_000, count: 900, share_pct: 51.5 },
    { key: "sementes", label: "Sementes", total: 14_000_000, count: 600, share_pct: 28.9 },
    { key: "ferramentas", label: "Ferramentas", total: 9_500_000, count: 340, share_pct: 19.6 },
  ],
  regions: [
    { province_id: "demo-p1", province: "Província Exemplo 1", revenue: 30_000_000, sales: 1_100, farmers: 700, suppliers: 3, share_pct: 61.9, change_pct: 25.1 },
    { province_id: "demo-p2", province: "Província Exemplo 2", revenue: 18_500_000, sales: 740, farmers: 420, suppliers: 2, share_pct: 38.1, change_pct: 16.8 },
  ],
  rankings: {
    products: [
      { name: "Adubo NPK 12-24-12 (exemplo)", category: "Insumos", quantity: 820, unit: "saco", total: 16_400_000, share_pct: 33.8, change_pct: 18.2 },
      { name: "Semente de milho (exemplo)", category: "Sementes", quantity: 1_400, unit: "kg", total: 9_800_000, share_pct: 20.2, change_pct: -4.1 },
      { name: "Enxada (exemplo)", category: "Ferramentas", quantity: 560, unit: "un", total: 4_480_000, share_pct: 9.2, change_pct: 7.5 },
    ],
    farmers: [
      { code: "AGR-EXEMPLO-1", name: "Produtor Exemplo 1", province: "Província Exemplo 1", sales: 9, total: 315_000 },
      { code: "AGR-EXEMPLO-2", name: "Produtor Exemplo 2", province: "Província Exemplo 2", sales: 7, total: 288_000 },
    ],
    suppliers: [
      { id: "demo-s1", name: "Fornecedor Exemplo A", nif: "5000000000", province: "Província Exemplo 1", sales: 1_050, revenue: 31_000_000, credit_notes: 900_000, net: 30_100_000, share_pct: 63.9, change_pct: 24.0 },
      { id: "demo-s2", name: "Fornecedor Exemplo B", nif: "5000000001", province: "Província Exemplo 2", sales: 790, revenue: 17_500_000, credit_notes: 350_000, net: 17_150_000, share_pct: 36.1, change_pct: 18.3 },
    ],
  },
  agt: {
    iva_by_rate: [
      { rate: "14%", base: 37_000_000, iva: 5_180_000, total: 42_180_000, lines: 2_100 },
      { rate: "5%", base: 15_400_000, iva: 770_000, total: 16_170_000, lines: 700 },
      { rate: "M11", base: 1_200_000, iva: 0, total: 1_200_000, lines: 80 },
    ],
    taxable_base: 53_600_000,
    iva_total: 5_950_000,
    credit_notes_iva: 150_000,
    iva_due: 5_800_000,
    invoices: 1_840,
    credit_notes: 12,
    pending_agt: 3,
    notes: ["Valores de exemplo — não correspondem a documentos reais."],
  },
};
