import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SupplierDetail from "./SupplierDetail";
import type { ApiSupplier } from "@/integrations/api/suppliers";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ hasPermission: () => true }) }));

const api = vi.hoisted(() => ({ get: vi.fn(), deactivate: vi.fn() }));
// Os separadores (lojas, POS, produtos...) ficam a carregar: o teste é sobre a recusa.
vi.mock("@/integrations/api/suppliers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/integrations/api/suppliers")>()),
  suppliersApi: new Proxy(api as Record<string, unknown>, {
    // A mesma função em cada acesso: uma nova a cada render faria ciclos.
    get: (target, prop: string) => (target[prop] ??= vi.fn(() => new Promise(() => {}))),
  }),
}));

const pending = {
  id: "f1", name: "Agro Supply", email: "geral@agro.ao", status: "pendente", nif: null, phone: null,
  municipality: { id: "m1", name: "Caála", province: { id: "p1", name: "Huambo" } }, provinces: [], user: null,
  activated_at: null, deactivated_at: null, deactivation_reason: null, created_at: "2026-12-09T10:00:00Z", logo_url: null,
} as unknown as ApiSupplier;

function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SupplierDetail supplierId="f1" onBack={() => {}} /></QueryClientProvider>);
}

describe("SupplierDetail: recusar o registo", () => {
  beforeEach(() => {
    api.get.mockResolvedValue(pending);
    api.deactivate.mockResolvedValue({ ...pending, status: "inativo", deactivation_reason: "x" });
  });

  it("exige um motivo de pelo menos 15 caracteres e avisa que segue por e-mail", async () => {
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: /Recusar/ }));

    expect(screen.getByText(/recebe um e-mail em geral@agro.ao com o motivo/)).toBeTruthy();
    const confirm = screen.getAllByRole("button", { name: /^Recusar$/ }).at(-1)!;
    const reason = screen.getByLabelText(/Motivo da recusa/);

    fireEvent.change(reason, { target: { value: "   Curto demais  " } });
    expect(screen.getByText(/faltam 3/)).toBeTruthy();
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(reason, { target: { value: "  Falta o alvará comercial.  " } });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);

    await waitFor(() => expect(api.deactivate).toHaveBeenCalledWith("f1", "Falta o alvará comercial."));
  });

  it("o backoffice não vê os vendedores do fornecedor", async () => {
    renderDetail();
    expect(await screen.findByRole("tab", { name: /Produtos/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Lojas/ })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Vendedores/ })).toBeNull();
  });
});
