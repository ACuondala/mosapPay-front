import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SupplierProductsTab, { type ProductsView } from "./SupplierProductsTab";
import type { CatalogSource, ProductWriter } from "./catalogSource";
import type { ApiSupplierProduct } from "@/integrations/api/suppliers";
import { ApiError } from "@/integrations/api/client";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const ureia = {
  id: "p1", supplier_id: "f1", name: "Ureia 46%", description: null, unit: "kg", price: 650, iva_rate: 14,
  tax_exemption_code: null, stock: 4, min_stock: 10, low_stock: true, max_per_farmer_per_season: null,
  patec_category: null, patec_number: null, status: "disponivel", created_at: "2026-12-09T10:00:00Z",
  category: { id: "c1", code: "FER", name: "Fertilizantes" }, patec: { id: "pt1", code: "P01", name: "Milho" },
} as ApiSupplierProduct;

const page = <T,>(data: T[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 20, total: data.length, from: 1, to: data.length } });

function renderTab(source: CatalogSource, view?: ProductsView) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SupplierProductsTab source={source} view={view} /></QueryClientProvider>);
}

/** A página e o resumo que a API devolveria para estes produtos. */
const productsPage = (items: ApiSupplierProduct[]) => {
  const low = items.filter((p) => p.low_stock);
  return {
    ...page(items),
    summary: {
      total: items.length, low_stock: low.length, out_of_stock: items.filter((p) => p.stock <= 0).length,
      no_price: items.filter((p) => p.price === 0).length,
      low_products: low.map(({ id, name, unit, stock, min_stock }) => ({ id, name, unit, stock, min_stock })),
    },
  };
};

/** items: os produtos que a página devolve. */
const base = ({ items = [ureia], ...over }: Partial<CatalogSource> & { items?: ApiSupplierProduct[] } = {}): CatalogSource => ({
  key: ["t", Math.random()],
  stores: vi.fn().mockResolvedValue([]),
  pos: vi.fn().mockResolvedValue([]),
  products: vi.fn().mockResolvedValue(items),
  storesPage: vi.fn().mockResolvedValue(page([])),
  posPage: vi.fn().mockResolvedValue(page([])),
  productsPage: vi.fn().mockResolvedValue(productsPage(items)),
  ...over,
});

const writer = (over: Partial<ProductWriter> = {}): ProductWriter => ({
  categories: vi.fn().mockResolvedValue([]),
  patecs: vi.fn().mockResolvedValue([]),
  patecItems: vi.fn().mockResolvedValue([]),
  saveProduct: vi.fn(),
  removeProduct: vi.fn(),
  importPatec: vi.fn(),
  move: vi.fn().mockResolvedValue({}),
  ...over,
});

describe("SupplierProductsTab", () => {
  it("no backoffice não cria, não importa, não edita: só vê o histórico", async () => {
    const movements = vi.fn().mockResolvedValue(page([{
      id: "m1", type: "entrada", type_label: "Entrada", quantity: 4, stock_before: 0, stock_after: 4,
      reason: "Guia 12", user: { id: "u1", name: "Agro Demo" }, created_at: "2026-12-09T10:00:00Z",
    }]));
    renderTab(base({ movements }));

    expect(await screen.findByText("Ureia 46%")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Novo produto/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Importar do PATEC/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Ações de/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Histórico de Ureia 46%" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Guia 12")).toBeTruthy();
    expect(movements).toHaveBeenCalledWith("p1", 1);
  });

  it("sem histórico (empresa por aprovar) não há coluna de ações", async () => {
    renderTab(base());
    expect(await screen.findByText("Ureia 46%")).toBeTruthy();
    expect(screen.queryByText("Ações")).toBeNull();
  });

  it("no portal regista uma saída, com motivo obrigatório", async () => {
    const user = userEvent.setup();
    const w = writer();
    renderTab(base({ movements: vi.fn().mockResolvedValue(page([])), catalog: w }));

    expect(await screen.findByRole("button", { name: /Novo produto/ })).toBeTruthy();
    expect(screen.getByText(/no stock mínimo ou abaixo/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Ações de Ureia 46%" }));
    await user.click(await screen.findByRole("menuitem", { name: /Movimentar stock/ }));

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: /Saída/ }));
    await user.type(within(dialog).getByLabelText(/^Quantidade/), "1,5");

    const submit = within(dialog).getByRole("button", { name: "Registar" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    await user.type(within(dialog).getByLabelText(/^Motivo/), "Sacos rotos");
    expect(submit.disabled).toBe(false);
    await user.click(submit);

    await waitFor(() => expect(w.move).toHaveBeenCalledWith("p1", { type: "saida", quantity: 1.5, reason: "Sacos rotos" }));
  });

  it("mostra a mensagem da API quando o stock não chega", async () => {
    const user = userEvent.setup();
    const w = writer({ move: vi.fn().mockRejectedValue(new ApiError("Dados inválidos", 422, { errors: { quantity: ["Stock insuficiente: só há 4 kg."] } })) });
    renderTab(base({ catalog: w }));

    await user.click(await screen.findByRole("button", { name: "Ações de Ureia 46%" }));
    await user.click(await screen.findByRole("menuitem", { name: /Movimentar stock/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Quantidade/), "10");
    await user.click(within(dialog).getByRole("button", { name: "Registar" }));

    expect(w.move).toHaveBeenCalledWith("p1", { type: "entrada", quantity: 10, reason: null });
    expect(await within(dialog).findByText("Stock insuficiente: só há 4 kg.")).toBeTruthy();
  });

  it("ao editar, o PATEC do produto fica selecionado mesmo que a lista chegue depois", async () => {
    const user = userEvent.setup();
    let resolvePatecs: (v: unknown) => void = () => {};
    const w = writer({
      categories: vi.fn().mockResolvedValue([{ id: "c1", code: "FER", name: "Fertilizantes" }]),
      patecs: vi.fn(() => new Promise((r) => { resolvePatecs = r; })) as ProductWriter["patecs"],
      saveProduct: vi.fn().mockResolvedValue(ureia),
    });
    renderTab(base({ catalog: w }));

    await user.click(await screen.findByRole("button", { name: "Ações de Ureia 46%" }));
    await user.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");

    resolvePatecs([{ id: "pt1", code: "P01", name: "Milho", cultures: null }]);
    expect(await within(dialog).findByText("P01 — Milho")).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(w.saveProduct).toHaveBeenCalledWith(expect.objectContaining({ patec_id: "pt1", product_category_id: "c1" }), "p1"));
  });
  it("separador Catálogo: nome, categoria, PATEC, unidade e limite (só leitura); editar só envia o catálogo", async () => {
    const user = userEvent.setup();
    const w = writer({
      categories: vi.fn().mockResolvedValue([{ id: "c1", code: "FER", name: "Fertilizantes" }]),
      patecs: vi.fn().mockResolvedValue([{ id: "pt1", code: "P01", name: "Milho", cultures: null }]),
      saveProduct: vi.fn().mockResolvedValue(ureia),
    });
    renderTab(base({ catalog: w, items: [{ ...ureia, max_per_farmer_per_season: 50 }] }), "catalog");

    expect(await screen.findByText("Ureia 46%")).toBeTruthy();
    expect(screen.getByText("Limite por época")).toBeTruthy();
    expect(screen.getByText("50 kg/produtor")).toBeTruthy();
    expect(screen.queryByText(/no stock mínimo ou abaixo/)).toBeNull();
    expect(screen.queryByText("Em stock")).toBeNull();
    expect(screen.getByRole("button", { name: "Eliminar Ureia 46%" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Editar Ureia 46%" }));
    const dialog = await screen.findByRole("dialog");
    expect((await within(dialog).findAllByText("P01 — Milho")).length).toBeGreaterThan(0);
    expect(within(dialog).queryByText(/Preço/)).toBeNull();
    expect(within(dialog).getByDisplayValue("50 kg")).toBeDisabled();
    expect(within(dialog).getByText("Definido pelo backoffice do MOSAP3.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limite por época de Ureia 46%" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(w.saveProduct).toHaveBeenCalledTimes(1));
    const [payload, id] = (w.saveProduct as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe("p1");
    expect(payload).toEqual({
      product_category_id: "c1", patec_id: "pt1", name: "Ureia 46%", description: null, unit: "kg",
    });
  });

  it("backoffice: define o limite por produtor/época (vazio = sem limite)", async () => {
    const user = userEvent.setup();
    const setLimit = vi.fn().mockResolvedValue({ ...ureia, max_per_farmer_per_season: 25 });
    renderTab(base({ items: [{ ...ureia, max_per_farmer_per_season: 50 }], setLimit }), "catalog");

    await user.click(await screen.findByRole("button", { name: "Limite por época de Ureia 46%" }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByDisplayValue("50");
    await user.clear(input);
    await user.type(input, "0");
    expect(within(dialog).getByText("Tem de ser maior que 0")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeDisabled();

    await user.clear(input);
    await user.type(input, "25");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledWith("p1", 25));

    await user.click(await screen.findByRole("button", { name: "Limite por época de Ureia 46%" }));
    const again = await screen.findByRole("dialog");
    await user.clear(within(again).getByDisplayValue("50"));
    await user.click(within(again).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(setLimit).toHaveBeenLastCalledWith("p1", null));
  });

  it("separador Stock & Preço: alerta, um só movimentar (o tipo escolhe-se no modal) e mudança de preço", async () => {
    const user = userEvent.setup();
    const w = writer({ saveProduct: vi.fn().mockResolvedValue(ureia) });
    renderTab(base({ catalog: w, movements: vi.fn().mockResolvedValue(page([])) }), "stock");

    expect(await screen.findByRole("alert")).toHaveTextContent("Ureia 46% (4 kg)");
    expect(screen.getByText("Em stock")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Novo produto/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ações de Ureia 46%" }));
    expect(screen.queryByRole("menuitem", { name: /Registar saída/ })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: /Movimentar stock/ }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("radio").map((r) => r.textContent)).toEqual([
      expect.stringContaining("Entrada"), expect.stringContaining("Saída"), expect.stringContaining("Acerto"),
    ]);
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    await user.click(screen.getByRole("button", { name: "Ações de Ureia 46%" }));
    await user.click(await screen.findByRole("menuitem", { name: /Alterar preço/ }));
    dialog = await screen.findByRole("dialog");
    const price = within(dialog).getByLabelText(/^Preço/);
    await user.clear(price);
    await user.type(price, "700");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(w.saveProduct).toHaveBeenCalledWith(
      { price: 700, iva_rate: 14, tax_exemption_code: null, min_stock: 10, status: "disponivel" }, "p1",
    ));
  });
});

describe("SupplierProductsTab: paginação", () => {
  it("pede as páginas e a pesquisa à API", async () => {
    const user = userEvent.setup();
    const fetchPage = vi.fn(async ({ page: n }: { page: number }) => ({
      ...productsPage([{ ...ureia, id: `p${n}`, name: `Produto da página ${n}` }]),
      meta: { current_page: n, last_page: 2, per_page: 15, total: 16, from: n === 1 ? 1 : 16, to: n === 1 ? 15 : 16 },
    }));
    renderTab(base({ productsPage: fetchPage as CatalogSource["productsPage"] }), "catalog");

    expect(await screen.findByText("Produto da página 1")).toBeTruthy();
    expect(screen.getByText("1–15 de 16")).toBeTruthy();
    expect(fetchPage).toHaveBeenCalledWith({ page: 1, per_page: 15, search: undefined });

    await user.click(screen.getByRole("button", { name: "Página seguinte" }));
    expect(await screen.findByText("Produto da página 2")).toBeTruthy();
    expect(fetchPage).toHaveBeenLastCalledWith({ page: 2, per_page: 15, search: undefined });

    await user.type(screen.getByLabelText("Procurar produto"), "ureia");
    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith({ page: 1, per_page: 15, search: "ureia" }));
  });
});
