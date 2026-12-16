import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import RevisaoInferencias from "./RevisaoInferencias";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const perms = vi.hoisted(() => ({ canUpdate: true }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ hasPermission: () => perms.canUpdate }) }));

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("@/integrations/api/client", async (orig) => {
  const actual = await orig<typeof import("@/integrations/api/client")>();
  return { ...actual, api: { ...actual.api, ...http } };
});

const row = (over: Record<string, unknown> = {}) => ({
  farmer_id: "f1", code: "AGR-X", full_name: "Produtor X", phone: "923000140",
  municipality_id: "m1", municipality: "Caála", province_id: "p1", province: "Huambo", field: "eca",
  suggestion: {
    eca_id: "e1", eca: "ECA A", source: "phone_neighbor_cluster", confidence: 99, votes: 7, total_neighbors: 7,
    min_phone_distance: 1, calibration_sample: 9830, alternatives: [],
  },
  rejected: false,
  ...over,
});

const response = {
  data: [row(), row({ farmer_id: "f2", code: "AGR-Z", full_name: "Produtor Z", suggestion: null })],
  meta: { current_page: 1, last_page: 1, per_page: 25, total: 2, from: 1, to: 2, batch_min_confidence: 75, batch_eligible: 1 },
  stats: { pending: 1279, with_suggestion: 857, high_confidence: 21, rejected: 0 },
  provinces: [{ id: "p1", name: "Huambo" }],
  calibration: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><RevisaoInferencias /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("RevisaoInferencias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    perms.canUpdate = true;
    http.get.mockImplementation(async (path: string) => (path === "/location-inferences" ? response : { data: [] }));
    http.post.mockResolvedValue({ data: { applied: 1, skipped: [] } });
  });

  it("mostra as sugestões e estatísticas vindas da API", async () => {
    renderPage();

    expect(await screen.findAllByText("ECA A")).not.toHaveLength(0);
    expect(screen.getByText(/^1\D?279$/)).toBeInTheDocument();
    expect(screen.getAllByText("Sem sugestão automática").length).toBeGreaterThan(0);
    expect(http.get).toHaveBeenCalledWith("/location-inferences", expect.objectContaining({ page: 1, per_page: 25, include_rejected: 0 }));
  });

  it("aceita uma sugestão pelo id do agricultor (a API recalcula)", async () => {
    renderPage();
    const [button] = await screen.findAllByRole("button", { name: "Aceitar sugestão para AGR-X" });
    await userEvent.click(button);

    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/location-inferences/accept", { farmer_ids: ["f1"] }));
  });

  it("aceita em lote as de confiança alta depois de confirmar", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /aceitar todas as de confiança alta/i }));
    await userEvent.click(screen.getByRole("button", { name: /^aceitar$/i }));

    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/location-inferences/accept", { all_eligible: true }));
  });

  it("recusa com motivo", async () => {
    renderPage();
    const [button] = await screen.findAllByRole("button", { name: "Recusar sugestão para AGR-X" });
    await userEvent.click(button);
    await userEvent.type(screen.getByLabelText(/motivo/i), "Mudou de aldeia");
    await userEvent.click(screen.getByRole("button", { name: /^recusar$/i }));

    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/location-inferences/f1/reject", { notes: "Mudou de aldeia" }));
  });

  it("sem farmers.update não mostra acções", async () => {
    perms.canUpdate = false;
    renderPage();
    await screen.findAllByText("ECA A");

    expect(screen.queryByRole("button", { name: /aceitar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /recusar/i })).not.toBeInTheDocument();
  });
});
