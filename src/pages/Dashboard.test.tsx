import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import type { DashboardOverview } from "@/integrations/api/dashboard";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" }, authReady: true, roles: ["admin"] }) }));
vi.mock("@/hooks/usePatecs", () => ({ usePatecs: () => ({ patecs: [] }) }));

const dashboard = vi.hoisted(() => ({ overview: vi.fn(), ecaBalances: vi.fn() }));
vi.mock("@/integrations/api/dashboard", () => ({ dashboardApi: dashboard }));

const overview: DashboardOverview = {
  scope: { type: "restricted", label: "Huíla", provinces: [{ id: "p1", name: "Huíla" }] },
  period: null,
  farmers: {
    total: 2934, eligible: 2900, female: 1500, male: 1430, no_gender: 4, without_patec: 2934, municipalities: 2, ecas: 120,
    by_status: [{ status: "Ativo", total: 2900 }], by_province: [{ id: "p1", name: "Huíla", total: 2934 }], by_patec: [],
  },
  parcels: { total: 0, area_ha: 0 },
  production: { total: 0, harvested: 0, area_ha: 0, yield_kg: 0, avg_yield_kg_ha: 0, by_culture: [] },
  livestock: { heads: 0, producers: 0, by_species: [] },
  incentives: {
    total: 10, amount: 1017600, paid_amount: 1017600, pending_amount: 0, female_farmers: 6, female_pct: 0.4,
    by_status: [{ status: "Pago", total: 10, amount: 1017600 }], by_province: [], by_month: [{ month: "2026-12", total: 10, amount: 1017600 }],
  },
  finance: { received: 1017600, spent: 0, balance: 1017600, utilization_rate: 0 },
  suppliers: { total: 23, active: 23, pending: 0 },
  deltas: null,
};

describe("Dashboard", () => {
  it("mostra os números da API e o âmbito do utilizador", async () => {
    dashboard.overview.mockResolvedValue(overview);
    dashboard.ecaBalances.mockResolvedValue([
      { eca_id: "e1", eca: "ECA Homochimo", municipality: "Chibia", farmers: 40, received: 0, spent: 0, balance: 0 },
      { eca_id: null, eca: null, municipality: null, farmers: 3, received: 0, spent: 0, balance: 0 },
    ]);

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Dashboard /></MemoryRouter>
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText(/^2\s934$/)).length).toBeGreaterThan(0);
    expect(screen.getByText("Âmbito: Huíla")).toBeInTheDocument();
    expect(screen.getByText("23 activos · 0 pendentes")).toBeInTheDocument();
    expect(screen.getByText("4 produtores sem registo de género", { exact: false })).toBeInTheDocument();
    expect(dashboard.overview).toHaveBeenCalledWith({ date_from: undefined, date_to: undefined });

    // Saldos por ECA da 1.ª província visível, pedidos à API.
    await waitFor(() => expect(dashboard.ecaBalances).toHaveBeenCalledWith("p1"));
    expect(await screen.findByText("ECA Homochimo")).toBeInTheDocument();
    expect(screen.getByText("(sem ECA)")).toBeInTheDocument();
  });
});
