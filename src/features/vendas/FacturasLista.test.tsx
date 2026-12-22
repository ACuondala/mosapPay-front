import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { FacturasLista } from "./FacturasLista";
import type { FacturaResumoDto } from "./api";

const auth = vi.hoisted(() => ({ role: "fornecedor" }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ hasRole: (r: string) => r === auth.role, hasPermission: () => true }),
}));

const api = vi.hoisted(() => ({
  facturas: vi.fn(),
  sincronizarFactura: vi.fn(),
  emitirNotaCredito: vi.fn(),
  documento: vi.fn(),
}));
vi.mock("./api", async (importOriginal) => {
  const original = await importOriginal<typeof import("./api")>();
  return { ...original, vendasApi: api, backofficeVendasApi: api };
});

const base = {
  document_status: "N" as const,
  document_date: "2026-12-22",
  sale_id: "s1",
  sale_code: "VND-20261222-0002",
  customer: { name: "João Kanda", tax_id: "999999999" },
  subtotal: 100,
  vat_amount: 14,
  total: 114,
  agt_error: null,
  created_at: "2026-12-22T10:00:00Z",
};
const docs: FacturaResumoDto[] = [
  { ...base, id: "ft", document_no: "FT FT1/1", document_type: "FT", document_title: "Factura", agt_status: "aceite" },
  { ...base, id: "rc", document_no: "RC RC1/1", document_type: "RC", document_title: "Recibo", agt_status: "pendente", referencia: "FT FT1/1" },
  { ...base, id: "fr", document_no: "FR FR1/1", document_type: "FR", document_title: "Factura/Recibo", agt_status: "aceite", nota_credito: "NC NC1/1" },
  { ...base, id: "nc", document_no: "NC NC1/1", document_type: "NC", document_title: "Nota de Crédito", agt_status: "enviado", referencia: "FR FR1/1" },
];

function renderLista(modo: "portal" | "backoffice" = "portal", url = "/fornecedor/facturas") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={client}>
        <FacturasLista modo={modo} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** Linha cuja primeira coluna é o documento (o número também aparece nas referências de outras linhas). */
const linha = (doc: string) =>
  screen.getAllByRole("row").find((r) => r.querySelector("td")?.textContent?.startsWith(doc)) as HTMLElement;

describe("FacturasLista — acções por documento", () => {
  beforeEach(() => {
    auth.role = "fornecedor";
    vi.clearAllMocks();
    api.facturas.mockResolvedValue({ data: docs, meta: { total: 4, last_page: 1 }, summary: { documentos: 4, liquido: 0, iva: 0, total: 0 } });
  });

  it("mostra a que documento se referem o recibo e a NC, e quem creditou a FR", async () => {
    renderLista();
    await screen.findAllByText("RC RC1/1");
    expect(within(linha("RC RC1/1")).getByText("FT FT1/1")).toBeInTheDocument();
    expect(within(linha("NC NC1/1")).getByText("FR FR1/1")).toBeInTheDocument();
    expect(within(linha("FR FR1/1")).getByText(/Creditado pela/)).toBeInTheDocument();
  });

  it("sincroniza um documento da linha", async () => {
    api.sincronizarFactura.mockResolvedValue({ agt_status: "enviado", agt_error: null });
    renderLista();
    await screen.findAllByText("RC RC1/1");
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar RC RC1/1 com a AGT" }));
    await waitFor(() => expect(api.sincronizarFactura).toHaveBeenCalledWith("rc"));
    // Aceites não têm botão.
    expect(screen.queryByRole("button", { name: "Sincronizar FT FT1/1 com a AGT" })).not.toBeInTheDocument();
  });

  it("NC só em FT/FR por creditar, com motivo", async () => {
    api.emitirNotaCredito.mockResolvedValue({
      id: "nc2", document_no: "NC NC1/2", document_type: "NC", document_status: "N", document_date: "2026-12-22",
      system_entry_date: "2026-12-22T10:00:00Z", sale_id: "s1", sale_code: "VND-20261222-0002",
      supplier: { name: "Agro", nif: "5417000000", address: null }, customer: { name: "João Kanda", tax_id: "999999999", country: "AO" },
      subtotal: 100, vat_amount: 14, total: 114, payment_method: null, qr_payload: null, agt_status: "pendente", agt_error: null,
      reference_document: { document_no: "FT FT1/1", reason: "Produto devolvido" }, lines: [],
    });
    renderLista();
    await screen.findAllByText("FT FT1/1");
    expect(screen.queryByRole("button", { name: /nota de crédito de FR FR1\/1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nota de crédito de RC/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Criar nota de crédito de FT FT1/1" }));
    const emitir = screen.getByRole("button", { name: "Emitir nota de crédito" });
    expect(emitir).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Produto devolvido" } });
    fireEvent.click(emitir);
    await waitFor(() => expect(api.emitirNotaCredito).toHaveBeenCalledWith("ft", "Produto devolvido"));
    // Abre a NC emitida, a dizer a que documento se refere.
    expect(await screen.findByText(/Nota de crédito referente a/)).toBeInTheDocument();
  });

  it("backoffice sincroniza mas não emite NC", async () => {
    auth.role = "admin";
    renderLista("backoffice");
    await screen.findAllByText("RC RC1/1");
    expect(screen.getByRole("button", { name: "Sincronizar RC RC1/1 com a AGT" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Criar nota de crédito/ })).not.toBeInTheDocument();
  });

  it("vindo da listagem de vendas (?search=), filtra pela venda em todos os anos", async () => {
    renderLista("portal", "/fornecedor/facturas?search=VND-20261222-0002");
    await waitFor(() =>
      expect(api.facturas).toHaveBeenCalledWith(expect.objectContaining({ search: "VND-20261222-0002", ano: undefined })),
    );
    expect(screen.getByLabelText("Pesquisar documentos")).toHaveValue("VND-20261222-0002");
  });
});
