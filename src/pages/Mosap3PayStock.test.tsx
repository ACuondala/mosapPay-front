import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Mosap3PayStock from "./Mosap3PayStock";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const stock = vi.hoisted(() => ({ list: vi.fn(), movements: vi.fn(), ledger: vi.fn(), analysis: vi.fn() }));
vi.mock("@/integrations/api/stock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/integrations/api/stock")>()),
  stockApi: stock,
}));
vi.mock("@/integrations/api/suppliers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/integrations/api/suppliers")>()),
  suppliersApi: {
    list: vi.fn().mockResolvedValue({ data: [{ id: "f1", name: "Agro Demo, Lda" }], meta: {} }),
    categories: vi.fn().mockResolvedValue([]),
    products: vi.fn().mockResolvedValue([{ id: "p1", name: "Ureia 46%" }]),
  },
}));

const meta = { current_page: 1, last_page: 1, per_page: 20, total: 1, from: 1, to: 1 };

stock.list.mockResolvedValue({
  data: [{
    id: "p1", name: "Ureia 46%", unit: "kg", price: 650, stock: 0, min_stock: 10, stock_status: "sem_stock", status: "disponivel",
    patec_code: "P01", category: { id: "c1", name: "Fertilizantes" }, supplier: { id: "f1", name: "Agro Demo, Lda", province: "Huambo" },
  }],
  meta: { ...meta, summary: { products: 1, out_of_stock: 1, low_stock: 0, suppliers: 1 } },
});
stock.movements.mockResolvedValue({
  data: [{ id: "m1", type: "venda", type_label: "Venda", quantity: -2, stock_before: 2, stock_after: 0, reason: null, user: null, created_at: "2026-12-09T10:00:00Z" }],
  meta,
});

const byType = [
  { type: "entrada", label: "Entrada", count: 3, quantity: 30 },
  { type: "saida", label: "Saída", count: 1, quantity: 2 },
  { type: "ajuste", label: "Acerto de inventário", count: 0, quantity: 0 },
  { type: "venda", label: "Venda", count: 0, quantity: 0 },
];

stock.ledger.mockResolvedValue({
  data: [{
    id: "m9", type: "saida", type_label: "Saída", quantity: -2, stock_before: 2, stock_after: 0, reason: "Sacos rotos", user: { id: "u1", name: "Agro Demo" },
    product: { id: "p1", name: "Ureia 46%", unit: "kg" }, supplier: { id: "f1", name: "Agro Demo, Lda" }, created_at: "2026-12-09T10:00:00Z",
  }],
  meta: { ...meta, by_type: byType },
});
stock.analysis.mockResolvedValue({
  days: 30,
  inventory: { products: 1, stock_value: 6500, out_of_stock: 1, low_stock: 0, suppliers: 1 },
  by_supplier: [{ id: "f1", name: "Agro Demo, Lda", products: 1, stock_value: 6500, out_of_stock: 1, low_stock: 0 }],
  by_category: [{ id: "c1", name: "Fertilizantes", products: 1, stock_value: 6500 }],
  movements_by_type: byType,
  timeline: [{ date: "2026-12-09", entrada: 3, saida: 1, ajuste: 0, venda: 0 }],
  top_products: [{ id: "p1", name: "Ureia 46%", unit: "kg", supplier: "Agro Demo, Lda", movements: 4, quantity_in: 30, quantity_out: 2 }],
});

function renderPage(url = "/mosap3pay/stock") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><Mosap3PayStock /></MemoryRouter></QueryClientProvider>);
}

describe("Mosap3PayStock", () => {
  it("lista o stock da API e só permite ver o histórico", async () => {
    renderPage();

    const row = (await screen.findByText("Ureia 46%")).closest("tr")!;
    expect(within(row).getByText("Sem stock")).toBeTruthy();
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Novo|Entrada|Ajust|Importar|Editar|Eliminar/ })).toBeNull();
    expect(stock.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));

    fireEvent.click(within(row).getByRole("button", { name: "Histórico de Ureia 46%" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Venda")).toBeTruthy();
    await waitFor(() => expect(stock.movements).toHaveBeenCalledWith("p1", 1));
  });

  it("movimentos: filtra pelo tipo a partir dos totais", async () => {
    renderPage("/mosap3pay/stock?tab=movimentos");

    expect(await screen.findByText("Sacos rotos")).toBeTruthy();
    expect(screen.getByText("Agro Demo, Lda", { selector: "td" })).toBeTruthy();
    expect(stock.ledger).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, type: undefined }));

    fireEvent.click(screen.getByRole("button", { name: /Saída/ }));
    await waitFor(() => expect(stock.ledger).toHaveBeenLastCalledWith(expect.objectContaining({ type: "saida" })));
  });

  it("análise: mostra valor, distribuição por tipo e produtos mais movimentados", async () => {
    renderPage("/mosap3pay/stock?tab=analise");

    expect(await screen.findByText("Valor do stock por empresa")).toBeTruthy();
    expect(screen.getByText("Produtos mais movimentados")).toBeTruthy();
    expect(screen.getByText("4 movimento(s) · últimos 30 dias, por dia")).toBeTruthy();
    expect(stock.analysis).toHaveBeenCalledWith({ supplier_id: undefined, product_category_id: undefined, days: 30 });
  });
});
