import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SupplierSellersTab from "./SupplierSellersTab";
import type { CatalogSource } from "./catalogSource";
import type { ApiSupplierSeller } from "@/integrations/api/supplierPortal";

// Os Select do radix usam APIs que o jsdom não tem.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const maria: ApiSupplierSeller = {
  id: "s1", user_id: "u1", name: "Maria Domingos", email: "maria@agro.ao",
  store: { id: "l1", name: "Loja Central" }, is_active: true, pin_locked: false, created_at: "2026-12-07T10:00:00Z",
};

function renderTab(source: CatalogSource) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SupplierSellersTab source={source} /></QueryClientProvider>);
}

const page = <T,>(data: T[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 15, total: data.length, from: data.length ? 1 : null, to: data.length || null } });
const summary = { total: 0, low_stock: 0, out_of_stock: 0, no_price: 0, low_products: [] };

/** rows: os vendedores que a página devolve. */
const readSource = ({ rows: sellers = [maria], ...over }: Partial<CatalogSource> & { rows?: ApiSupplierSeller[] } = {}): CatalogSource => ({
  key: ["t", Math.random()],
  stores: vi.fn().mockResolvedValue([]),
  pos: vi.fn().mockResolvedValue([]),
  sellers: vi.fn().mockResolvedValue(sellers),
  products: vi.fn().mockResolvedValue([]),
  storesPage: vi.fn().mockResolvedValue(page([])),
  posPage: vi.fn().mockResolvedValue(page([])),
  sellersPage: vi.fn().mockResolvedValue(page(sellers)),
  productsPage: vi.fn().mockResolvedValue({ ...page([]), summary }),
  ...over,
});

describe("SupplierSellersTab", () => {
  it("sem escrita (conta de vendedor) só mostra os vendedores", async () => {
    renderTab(readSource());

    expect(await screen.findByText("Maria Domingos")).toBeTruthy();
    expect(screen.getByText("Loja Central")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Novo vendedor/ })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("no portal cria o vendedor com e-mail e PIN", async () => {
    const saveSeller = vi.fn().mockResolvedValue({ ...maria, id: "s2", name: "João", email: "joao@agro.ao" });
    renderTab(readSource({ rows: [], saveSeller }));

    fireEvent.click(await screen.findByRole("button", { name: /Novo vendedor/ }));
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "João" } });
    fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: "joao@agro.ao" } });
    fireEvent.change(screen.getByLabelText(/^PIN do POS/), { target: { value: "12a" } });

    const submit = screen.getByRole("button", { name: "Criar vendedor" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("O PIN deve ter 4 a 6 dígitos.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^PIN do POS/), { target: { value: "4821" } });
    fireEvent.click(submit);

    await waitFor(() => expect(saveSeller).toHaveBeenCalledWith({ name: "João", email: "joao@agro.ao", store_id: null, pin: "4821" }, undefined));
  });

  it("mostra porque não pode registar", async () => {
    renderTab(readSource({ readOnlyReason: "A sua empresa ainda não foi aprovada." }));
    expect(await screen.findByText("A sua empresa ainda não foi aprovada.")).toBeTruthy();
  });
});
