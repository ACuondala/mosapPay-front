import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import GestaoProvincias from "./GestaoProvincias";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/integrations/api/client", async (orig) => {
  const actual = await orig<typeof import("@/integrations/api/client")>();
  return { ...actual, api: { ...actual.api, ...http } };
});

const overview = (canManage: boolean) => ({
  data: [
    { id: "p1", name: "Huambo", slug: "huambo", capital: "Huambo", municipalities_count: 2, ecas_count: 1, farmers_count: 1234, municipality_names: ["Bailundo", "Caála"] },
    { id: "p2", name: "Bié", slug: "bie", capital: "Cuíto", municipalities_count: 0, ecas_count: 0, farmers_count: 0, municipality_names: [] },
  ],
  totals: { provinces: 2, municipalities: 2, ecas: 1, farmers: 1234 },
  meta: { can_manage: canManage },
});

const details = {
  province: { id: "p1", name: "Huambo", slug: "huambo", capital: "Huambo" },
  municipalities: [
    { id: "m1", name: "Bailundo", ecas_count: 0, farmers_count: 0 },
    { id: "m2", name: "Caála", ecas_count: 1, farmers_count: 1234 },
  ],
  ecas: [{ id: "e1", name: "ECA Caála", municipality_id: "m2", municipality: "Caála", village: null, technician: "Pedro", technician_phone: null, status: "active", total_area: null, active_cycles: 0, farmers_count: 1200 }],
  farmers_without_eca: 34,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><GestaoProvincias /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("GestaoProvincias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.post.mockResolvedValue({ data: {} });
  });

  it("mostra as contagens da API e o detalhe com municípios e ECAs", async () => {
    http.get.mockImplementation(async (path: string) => (path === "/provinces/management" ? overview(true) : { data: details }));
    renderPage();

    expect(await screen.findByText("Huambo")).toBeInTheDocument();
    // Total de produtores (resumo e cartão da província), formatado pt-AO.
    expect(screen.getAllByText(/^1\D?234$/).length).toBeGreaterThanOrEqual(2);

    await userEvent.click(screen.getByText("Huambo"));
    expect(await screen.findByText("ECA Caála")).toBeInTheDocument();
    expect(http.get).toHaveBeenCalledWith("/provinces/p1/management");
    expect(screen.getByText(/34 sem ECA/)).toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText("Novo município..."), "Longonjo");
    await userEvent.click(screen.getByRole("button", { name: /adicionar/i }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/municipalities", { province_id: "p1", name: "Longonjo" }));
  });

  it("sem provinces.manage não mostra as acções de escrita", async () => {
    http.get.mockImplementation(async (path: string) => (path === "/provinces/management" ? overview(false) : { data: details }));
    renderPage();

    await userEvent.click(await screen.findByText("Huambo"));
    await screen.findByText("ECA Caála");
    expect(screen.queryByPlaceholderText("Novo município...")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nova eca/i })).not.toBeInTheDocument();
  });
});
