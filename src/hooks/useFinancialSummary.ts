/**
 * Resumo financeiro dos agricultores (mostrado por FinancialSummaryCards).
 * Os totais vêm calculados da API (ex.: finance de /dashboard e de
 * /ecas/provinces/{slug}); aqui fica só o tipo partilhado.
 */
export interface FinancialSummary {
  recebido: number;
  gasto: number;
  saldo: number;
  beneficiarios: number;
  totalFarmers: number;
  utilizationPct: number;
}
