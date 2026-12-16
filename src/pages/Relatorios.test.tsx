import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Relatorios from "./Relatorios";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/integrations/api/client", async (orig) => {
  const actual = await orig<typeof import("@/integrations/api/client")>();
  return { ...actual, api: { ...actual.api, ...http } };
});

const options = {
  provinces: [{ id: "p1", name: "Huambo" }, { id: "p2", name: "Bié" }],
  municipalities: [{ id: "m1", name: "Caála", province_id: "p1" }],
  ecas: [{ id: "e1", name: "ECA Caála", province_id: "p1", municipality_id: "m1" }],
  statuses: [{ value: "Pendente", total: 3 }, { value: "Ativo", total: 10 }],
  types: [{ id: "agricultores_estado", label: "Agricultores por Estado", description: "Por estado", date_filter: "Data de registo do agricultor" }],
};

const report = {
  type: "agricultores_estado", title: "Agricultores por Estado", group_by: "province", date_filter: "Data de registo do agricultor",
  generated_at: "2026-12-14T10:00:00Z", generated_by: "Gestor", filters: [],
  columns: [
    { key: "region", label: "Província", format: "text" },
    { key: "st_ativo", label: "Ativo", format: "int" },
    { key: "eligible_pct", label: "% Elegíveis", format: "pct" },
  ],
  rows: [
    { key: "p1", region: "Huambo", st_ativo: 10, eligible_pct: 76.9 },
    { key: "p2", region: "Bié", st_ativo: 0, eligible_pct: 0 },
  ],
  totals: { st_ativo: 10, eligible_pct: 76.9 },
  summary: [{ label: "Agricultores", value: 13, format: "int" }],
  chart: { type: "stacked", series: [{ key: "st_ativo", label: "Ativo" }] },
  insights: [{ level: "warning", title: "Pendentes por validar", text: "3 agricultores estão Pendentes." }],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><Relatorios /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Relatorios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockImplementation(async (path: string) => (path === "/reports/filters" ? { data: options } : { data: report }));
  });

  it("usa os filtros e o relatório da API, com a análise automática", async () => {
    renderPage();

    await userEvent.click(await screen.findByText("Agricultores por Estado"));
    expect(screen.getByText("Todas as províncias (2)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /gerar relatório/i }));

    await waitFor(() => expect(http.get).toHaveBeenCalledWith("/reports/agricultores_estado", expect.objectContaining({ province_id: undefined })));
    expect(await screen.findByText("Pendentes por validar")).toBeInTheDocument();
    expect(screen.getByText("Bié")).toBeInTheDocument();
    expect(screen.getAllByText("76,9%")).toHaveLength(2); // linha e total
    expect(screen.getByText("TOTAL")).toBeInTheDocument();
    expect(screen.getByText(/Utilizador: Gestor/)).toBeInTheDocument();
  });
});
