import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Mosap3PayAnalisePrecos from "./Mosap3PayAnalisePrecos";

// recharts (ResponsiveContainer) precisa do ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("@/integrations/api/client", async (orig) => {
  const actual = await orig<typeof import("@/integrations/api/client")>();
  return { ...actual, api: { ...actual.api, ...http } };
});
vi.mock("@/hooks/usePatecCatalogIndex", () => ({
  usePatecCatalogIndex: () => ({ loading: false, isInAnyPatec: () => false, getPatecCodes: () => [] }),
}));

const row = {
  product_key: "ureia 46%|kg", product_id: "p-d", product_name: "Ureia 46%", category: "Insumos", unit: "kg",
  supplier_id: "s-d", supplier_name: "Agro D", current_price: 2000, avg_price: 1250, median_price: 1000,
  min_price: 1000, max_price: 2000, stddev_price: 433, suppliers_count: 4, deviation_pct: 60,
  severity: "alta", last_changed_at: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><Mosap3PayAnalisePrecos /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Mosap3PayAnalisePrecos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockImplementation(async (path: string) => {
      if (path === "/price-analysis") return { data: [row] };
      if (path === "/price-analysis/changes") return { data: [] };
      if (path === "/price-reviews") return { data: [] };
      return { data: [] };
    });
    http.post.mockResolvedValue({ data: { alerts_evaluated: 1, notifications_created: 1, alerts_skipped: 0 } });
    http.put.mockResolvedValue({ data: [] });
  });

  it("mostra a comparação da API, notifica pela API e revê só com o id do produto", async () => {
    renderPage();

    expect((await screen.findAllByText("Agro D")).length).toBeGreaterThan(0);
    expect(http.get).toHaveBeenCalledWith("/price-analysis", { min_suppliers: 3, high_pct: 40, medium_pct: 25 });
    // Há um alerta alto: notifica uma vez em silêncio, pela API.
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith("/price-analysis/notify", { min_suppliers: 3, high_pct: 40, medium_pct: 25 }),
    );

    await userEvent.click(screen.getAllByTitle("Marcar como revisto")[0]);
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /marcar como revisto/i }));

    await waitFor(() =>
      expect(http.put).toHaveBeenCalledWith("/price-reviews", { product_ids: ["p-d"], notes: null }),
    );
  });

  it("a evolução lê o histórico do produto", async () => {
    http.get.mockImplementation(async (path: string) => {
      if (path === "/price-analysis") return { data: [row] };
      if (path === "/supplier-products/p-d/price-history") {
        return {
          data: [{
            id: "h1", product_id: "p-d", product_name: "Ureia 46%", unit: "kg", supplier_id: "s-d", supplier_name: "Agro D",
            previous_price: 1500, new_price: 2000, delta: 500, change_pct: 33.33, reason: null,
            created_by: "Dono Agro D", created_at: "2026-12-10T10:00:00Z",
          }],
        };
      }
      return { data: [] };
    });
    renderPage();

    await screen.findAllByText("Agro D");
    await userEvent.click(screen.getAllByTitle("Ver evolução")[0]);

    expect(await screen.findByText("Dono Agro D")).toBeInTheDocument();
    expect(screen.getByText("+33.3%")).toBeInTheDocument();
  });
});
