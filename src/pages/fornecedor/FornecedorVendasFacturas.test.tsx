import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

const api = vi.hoisted(() => ({ listar: vi.fn(), obter: vi.fn(), factura: vi.fn(), facturas: vi.fn(), documento: vi.fn() }));
vi.mock("@/features/vendas/api", async (orig) => ({ ...(await orig<typeof import("@/features/vendas/api")>()), vendasApi: api }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import FornecedorVendas from "./FornecedorVendas";
import FornecedorFacturas from "./FornecedorFacturas";

const wrap = (ui: ReactNode) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );

const meta = { current_page: 1, last_page: 1, per_page: 20, total: 1 };
const factura = {
  id: "i1", document_no: "FR FR6126S7785N/1", document_type: "FR", document_status: "N", document_date: "2026-12-16",
  system_entry_date: "2026-12-16T10:00:00Z", sale_id: "v1", sale_code: "VND-20261216-0001",
  supplier: { name: "Agro Huambo", nif: "5417179361", address: null }, customer: { name: "João Kanda", tax_id: "999999999", country: "AO" },
  subtotal: 100000, vat_amount: 14000, total: 114000, payment_method: "MM", qr_payload: "https://agt/x", agt_status: "enviado", agt_error: null,
  lines: [{ line_number: 1, description: "Adubo NPK", unit: "UN", quantity: 2, unit_price_base: 50000, tax_code: "NOR", tax_percentage: 14, tax_exemption_code: null, tax_contribution: 14000, line_net: 100000, line_gross: 114000 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.listar.mockResolvedValue({
    data: [{
      id: "v1", codigo: "VND-20261216-0001", estado: "pago", estado_rotulo: "Pago", produtor: { id: "f1", codigo: "AGR-001", nome: "João Kanda" },
      vendedor: "Maria", pos: "POS-1", subtotal: 100000, iva: 14000, total: 114000, pago: 114000, em_divida: 0, parcelas_pagas: 3,
      prazo: null, factura: { id: "i1", numero: "FR FR6126S7785N/1" }, criada_em: "2026-12-16T10:00:00Z", concluida_em: null,
    }],
    meta,
    summary: { vendas: 1, em_aberto: 0, total: 114000, pago: 114000 },
  });
  api.facturas.mockResolvedValue({
    data: [{ ...factura, document_title: "Factura/Recibo", customer: { name: "João Kanda", tax_id: "999999999" }, created_at: "2026-12-16T10:00:00Z" }],
    meta,
    summary: { documentos: 1, liquido: 100000, iva: 14000, total: 114000 },
  });
  api.factura.mockResolvedValue(factura);
  api.documento.mockResolvedValue(factura);
});

describe("Histórico de vendas do portal", () => {
  it("lista as vendas da API, filtra por estado e liga a factura à listagem de facturas", async () => {
    wrap(<FornecedorVendas />);

    expect(await screen.findByText("VND-20261216-0001")).toBeInTheDocument();
    expect(screen.getByText("Maria")).toBeInTheDocument();
    expect(api.listar).toHaveBeenCalledWith(expect.objectContaining({ page: 1, per_page: 20 }));

    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-01" } });
    await waitFor(() => expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({ de: "2026-12-01" })));

    // A coluna Factura leva à listagem de facturas, filtrada pela venda.
    expect(screen.getByRole("link", { name: "FR FR6126S7785N/1" })).toHaveAttribute(
      "href",
      "/fornecedor/facturas?search=VND-20261216-0001",
    );
    expect(api.obter).not.toHaveBeenCalled();
  });
});

describe("Documentos fiscais do portal", () => {
  it("lista os documentos do ano com o resumo da API e abre o documento", async () => {
    wrap(<FornecedorFacturas />);

    expect(await screen.findByText("FR FR6126S7785N/1")).toBeInTheDocument();
    expect(api.facturas).toHaveBeenCalledWith(expect.objectContaining({ ano: new Date().getFullYear(), page: 1 }));
    expect(screen.getByText("Enviado")).toBeInTheDocument();

    fireEvent.click(screen.getByText("FR FR6126S7785N/1"));
    await waitFor(() => expect(api.documento).toHaveBeenCalledWith("i1"));
    expect(await screen.findByText("Adubo NPK")).toBeInTheDocument();
  });
});
