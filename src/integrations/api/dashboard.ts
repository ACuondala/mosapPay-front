import { api } from "./client";

/**
 * Painel inicial (GET /v1/dashboard). A API calcula tudo e conta só os
 * agricultores que o utilizador vê; o front só mostra.
 */

export interface DashboardPeriodParams {
  date_from?: string;
  date_to?: string;
}

export interface DashboardOverview {
  scope: { type: "global" | "restricted"; label: string; provinces: { id: string; name: string }[] };
  period: { from: string; to: string } | null;
  farmers: {
    total: number;
    eligible: number;
    female: number;
    male: number;
    no_gender: number;
    without_patec: number;
    municipalities: number;
    ecas: number;
    by_status: { status: string; total: number }[];
    by_province: { id: string; name: string; total: number }[];
    by_patec: { id: string; code: string; name: string; total: number }[];
  };
  parcels: { total: number; area_ha: number };
  production: {
    total: number;
    harvested: number;
    area_ha: number;
    yield_kg: number;
    avg_yield_kg_ha: number;
    by_culture: { culture: string; total: number; area_ha: number; yield_kg: number }[];
  };
  livestock: {
    heads: number;
    producers: number;
    by_species: { species: string; heads: number; producers: number }[];
  };
  incentives: {
    total: number;
    amount: number;
    paid_amount: number;
    pending_amount: number;
    female_farmers: number;
    female_pct: number;
    by_status: { status: string; total: number; amount: number }[];
    by_province: { name: string; total: number; amount: number }[];
    by_month: { month: string; total: number; amount: number }[];
  };
  finance: { received: number; spent: number; balance: number; utilization_rate: number };
  suppliers: { total: number; active: number; pending: number };
  /** Variação (%) face ao período anterior; null sem período. */
  deltas: Record<"farmers" | "parcels" | "area_ha" | "incentives" | "incentive_amount", number | null> | null;
}

export interface EcaBalanceRow {
  eca_id: string | null;
  eca: string | null;
  municipality: string | null;
  farmers: number;
  received: number;
  spent: number;
  balance: number;
}

export const dashboardApi = {
  async overview(params: DashboardPeriodParams = {}): Promise<DashboardOverview> {
    return (await api.get<{ data: DashboardOverview }>("/dashboard", { ...params })).data;
  },

  async ecaBalances(provinceId: string): Promise<EcaBalanceRow[]> {
    return (await api.get<{ data: EcaBalanceRow[] }>("/dashboard/eca-balances", { province_id: provinceId })).data;
  },
};
