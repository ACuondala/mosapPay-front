import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import FornecedorDashboard from "./FornecedorDashboard";
import type { PortalDashboard } from "@/integrations/api/supplierPortal";

vi.mock("@/components/fornecedor/portalContext", () => ({
  usePortal: () => ({ supplier: { id: "s1", name: "Agro Huambo" }, isSeller: false, portal: null }),
}));

const portal = vi.hoisted(() => ({ dashboard: vi.fn() }));
vi.mock("@/integrations/api/supplierPortal", () => ({ supplierPortalApi: portal }));

const data: PortalDashboard = {
  supplier: { id: "s1", name: "Agro Huambo", status: "ativo" },
  products: { total: 3, available: 2, out_of_stock: 1, low_stock: 1, stock_value: 13000, by_category: [{ name: "Insumos", total: 3 }] },
  network: { stores: { total: 2, active: 1 }, pos: { total: 1, active: 1 }, sellers: { total: 4, active: 3 } },
  movements: { days: 30, total: 2, quantity_in: 5, quantity_out: 3 },
  attention: [{ id: "p3", name: "Ureia", unit: "saco", stock: 0, min_stock: 0 }],
  recent_movements: [{
    id: "m1", type: "saida", type_label: "Saída", product: "Milho", unit: "saco", quantity: 3, change: -3, stock_after: 12,
    user: "Loja", created_at: "2026-12-11T10:00:00+01:00",
  }],
};

describe("FornecedorDashboard", () => {
  it("mostra os números do painel da API", async () => {
    portal.dashboard.mockResolvedValue(data);

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><FornecedorDashboard /></MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Produtos no catálogo")).toBeInTheDocument();
    expect(screen.getByText(/^13\s000 Kz$/)).toBeInTheDocument();
    expect(screen.getByText("3 ativos")).toBeInTheDocument();
    expect(screen.getByText("Ureia")).toBeInTheDocument();
    expect(screen.getByText("Milho")).toBeInTheDocument();
    expect(screen.getByText("−3 saco")).toBeInTheDocument();
    expect(portal.dashboard).toHaveBeenCalledTimes(1);
  });
});
