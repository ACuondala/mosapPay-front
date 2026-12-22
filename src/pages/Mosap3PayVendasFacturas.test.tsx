import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

const bo = vi.hoisted(() => ({ listar: vi.fn(), obter: vi.fn(), facturas: vi.fn(), documento: vi.fn(), series: vi.fn() }));
const portal = vi.hoisted(() => ({ listar: vi.fn(), facturas: vi.fn() }));
vi.mock("@/features/vendas/api", async (orig) => ({
  ...(await orig<typeof import("@/features/vendas/api")>()),
  backofficeVendasApi: bo,
  vendasApi: portal,
}));
vi.mock("@/integrations/api/suppliers", () => ({
  suppliersApi: { list: vi.fn().mockResolvedValue({ data: [{ id: "s1", name: "Agro Huambo" }] }) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import Mosap3PayVendas from "./Mosap3PayVendas";
import Mosap3PayFacturas from "./Mosap3PayFacturas";
import Mosap3PayConfiguracoes from "./Mosap3PayConfiguracoes";

const wrap = (ui: ReactNode) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
const meta = { current_page: 1, last_page: 1, per_page: 20, total: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  bo.listar.mockResolvedValue({
    data: [{
      id: "v1", codigo: "VND-20261216-0001", estado: "pago", estado_rotulo: "Pago", produtor: { id: "f1", codigo: "AGR-001", nome: "João Kanda" },
      fornecedor: { id: "s1", nome: "Agro Huambo", nif: "5417179361" }, vendedor: "Maria", pos: "POS-1", subtotal: 0, iva: 0, total: 7980,
      pago: 7980, em_divida: 0, parcelas_pagas: 1, prazo: null, factura: { id: "i1", numero: "FR FR6126S7785N/1" }, criada_em: null, concluida_em: null,
    }],
    meta,
    summary: { vendas: 1, em_aberto: 0, total: 7980, pago: 7980 },
  });
  bo.facturas.mockResolvedValue({
    data: [{
      id: "i1", document_no: "FR FR6126S7785N/1", document_type: "FR", document_title: "Factura/Recibo", document_status: "N", document_date: "2026-12-16",
      sale_id: "v1", sale_code: "VND-20261216-0001", supplier: { id: "s1", name: "Agro Huambo", nif: "5417179361" },
      customer: { name: "João Kanda", tax_id: "999999999" }, subtotal: 7000, vat_amount: 980, total: 7980, agt_status: null, agt_error: null, created_at: "",
    }],
    meta,
    summary: { documentos: 1, liquido: 7000, iva: 980, total: 7980 },
  });
  bo.series.mockResolvedValue([{
    id: 1, supplier_id: "s1", supplier: { id: "s1", name: "Agro Huambo", nif: "5417179361" }, document_type: "FR", series: "FR6126S7785N",
    establishment: "SEDE", fiscal_year: 2026, counter: 1, first_number: null, last_number: null, authorized_quantity: null, status: "ativa", created_at: null,
  }]);
});

describe("Backoffice: só consulta, de todas as empresas", () => {
  it("vendas vêm de /sales com o fornecedor e sem acções de venda", async () => {
    wrap(<Mosap3PayVendas />);
    expect(await screen.findByText("VND-20261216-0001")).toBeInTheDocument();
    expect(screen.getAllByText("Agro Huambo").length).toBeGreaterThan(0);
    expect(bo.listar).toHaveBeenCalled();
    expect(portal.listar).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Cancelar|Nova venda|Pedir PIN/ })).not.toBeInTheDocument();
  });

  it("facturas vêm de /invoices com o fornecedor", async () => {
    wrap(<Mosap3PayFacturas />);
    expect(await screen.findByText("FR FR6126S7785N/1")).toBeInTheDocument();
    expect(screen.getByText("NIF 5417179361")).toBeInTheDocument();
    expect(portal.facturas).not.toHaveBeenCalled();
  });

  it("séries vêm de /invoice-series, sem registar nem fechar", async () => {
    wrap(<Mosap3PayConfiguracoes />);
    expect(await screen.findByText("FR6126S7785N")).toBeInTheDocument();
    await waitFor(() => expect(bo.series).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Nova série|Fechar|Registar/ })).not.toBeInTheDocument();
  });
});
