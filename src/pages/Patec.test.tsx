import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ApiFarmer } from "@/integrations/api/farmers";
import type { ApiPatecCatalog, PatecSummary } from "@/integrations/api/patecs";

// ---- Mocks --------------------------------------------------------------
// A página não filtra nem conta nada: tudo vem da API (/patecs/summary,
// /farmers com filtros, PUT /farmers/{id}/patecs...). Os testes verificam que
// mostra o que a API devolve e que lhe envia os filtros e as acções.

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
  Toaster: () => null,
}));

const useAuthMock = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/hooks/useAutoRetryOnError", () => ({ useAutoRetryOnError: () => undefined }));

// recharts precisa de dimensões reais; no jsdom basta não desenhar.
vi.mock("recharts", async () => {
  const actual = await vi.importActual<object>("recharts");
  return { ...actual, ResponsiveContainer: () => null };
});

const patecsApiMock = vi.hoisted(() => ({
  list: vi.fn(),
  summary: vi.fn(),
  syncFarmer: vi.fn(),
  assign: vi.fn(),
  distribute: vi.fn(),
}));
vi.mock("@/integrations/api/patecs", () => ({
  patecsApi: patecsApiMock,
  seasonsApi: { list: vi.fn().mockResolvedValue([]) },
}));

const farmersListMock = vi.fn();
vi.mock("@/integrations/api/farmers", () => ({
  farmersApi: {
    list: (...args: unknown[]) => farmersListMock(...args),
    municipalities: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/integrations/api/lookups", () => ({
  lookupsApi: {
    provinces: vi.fn().mockResolvedValue([{ id: "prov-bg", name: "Benguela", ecas: [] }]),
  },
}));

import Patec from "./Patec";

// ---- Helpers ------------------------------------------------------------

function patec(n: number, overrides: Partial<ApiPatecCatalog> = {}): ApiPatecCatalog {
  return {
    id: `patec-${n}`,
    code: `PATEC-0${n}`,
    name: `PATEC ${n}`,
    description: null,
    cultures: n === 1 ? ["Milho", "Feijão"] : ["Massango"],
    icon: "wheat",
    color_token: "amber",
    legacy_number: n,
    sort_order: n,
    is_active: true,
    season_ids: [],
    items_count: 3,
    farmers_count: 0,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function farmer(i: number, patecs: ApiPatecCatalog[] = []): ApiFarmer {
  return {
    id: `farmer-${i}`,
    code: `AGR-${i}`,
    full_name: `Produtor ${i}`,
    status: "Ativo",
    municipality: { id: "m1", name: "Lobito", province_id: "prov-bg", province: { id: "prov-bg", name: "Benguela" } },
    eca: { id: "e1", name: "Elavoko", province_id: "prov-bg" },
    patecs: patecs.map((p) => ({ ...p, cultures: p.cultures })),
  } as ApiFarmer;
}

const SUMMARY: PatecSummary = {
  total: 115,
  assigned: 95,
  unassigned: 20,
  patecs: [
    { id: "patec-1", code: "PATEC-01", farmers_count: 60 },
    { id: "patec-2", code: "PATEC-02", farmers_count: 40 },
  ],
};

function setup(permissions: string[]) {
  useAuthMock.mockReturnValue({
    user: { id: "u1" },
    authReady: true,
    hasPermission: (p: string) => permissions.includes(p),
  });
  patecsApiMock.list.mockResolvedValue([patec(1), patec(2)]);
  patecsApiMock.summary.mockResolvedValue(SUMMARY);
  farmersListMock.mockResolvedValue({
    data: [farmer(1, [patec(1)]), farmer(2)],
    meta: { current_page: 1, last_page: 1, per_page: 15, total: 2 },
  });
}

function renderPage(url = "/patec") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Patec />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  cleanup();
});

// ---- Tests --------------------------------------------------------------

describe("Patec — dados e acções pela API", () => {
  it("mostra os totais do /patecs/summary e os agricultores da página", async () => {
    setup(["farmers.update"]);
    renderPage();

    await waitFor(() => expect(screen.getAllByText("115").length).toBeGreaterThan(0));
    expect(screen.getByText(/20 sem PATEC/)).toBeInTheDocument();
    expect(screen.getAllByText("60").length).toBeGreaterThan(0);
    expect(await screen.findAllByText("Produtor 1")).not.toHaveLength(0);
    expect(screen.getAllByText("Não atribuído").length).toBeGreaterThan(0);
    expect(patecsApiMock.summary).toHaveBeenCalledWith(null);
    expect(farmersListMock).toHaveBeenCalledWith({ page: 1, per_page: 15 });
  });

  it("filtro 'Sem PATEC' e província são enviados à API", async () => {
    setup(["farmers.update"]);
    renderPage("/patec?province=Benguela&patec=none");

    await waitFor(() =>
      expect(farmersListMock).toHaveBeenLastCalledWith({ page: 1, per_page: 15, province_id: "prov-bg", without_patec: true })
    );
    expect(patecsApiMock.summary).toHaveBeenLastCalledWith("prov-bg");
  });

  it("guardar os pacotes de um agricultor chama PUT /farmers/{id}/patecs", async () => {
    setup(["farmers.update"]);
    patecsApiMock.syncFarmer.mockResolvedValue(farmer(2, [patec(2)]));
    renderPage();

    const buttons = await screen.findAllByRole("button", { name: /Pacotes/ });
    fireEvent.click(buttons[buttons.length - 1]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getAllByRole("checkbox")[0]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(patecsApiMock.syncFarmer).toHaveBeenCalled());
    expect(patecsApiMock.syncFarmer).toHaveBeenCalledWith("farmer-2", ["patec-1"], null);
  });

  it("sem farmers.update não mostra acções de atribuição", async () => {
    setup([]);
    renderPage();

    await screen.findAllByText("Produtor 1");
    expect(screen.queryByRole("button", { name: /Atribuir por região/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Pacotes/ })).toBeNull();
  });
});
