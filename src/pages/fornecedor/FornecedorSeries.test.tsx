import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ invoiceSeries: vi.fn(), createInvoiceSeries: vi.fn(), closeInvoiceSeries: vi.fn() }));
vi.mock("@/integrations/api/supplierPortal", async (orig) => ({
  ...(await orig<typeof import("@/integrations/api/supplierPortal")>()),
  supplierPortalApi: api,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import FornecedorSeries from "./FornecedorSeries";

const ano = new Date().getFullYear();
const serie = {
  id: 1, supplier_id: "s1", document_type: "FR", series: "FR6126S7785N", agt_series_code: "FR6126S7785N", registered_agt: true,
  establishment: "LOJA1", fiscal_year: ano, counter: 3, first_number: 1, last_number: 500, authorized_quantity: 500,
  status: "ativa", created_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  api.invoiceSeries.mockResolvedValue([serie]);
  api.createInvoiceSeries.mockResolvedValue({ ...serie, id: 2, document_type: "FT", series: "FT6126S9523N" });
});

describe("FornecedorSeries", () => {
  it("o formulário pede só tipo, ano e estabelecimento; o código vem da AGT", async () => {
    render(<FornecedorSeries />);
    await screen.findByText("FR6126S7785N");
    fireEvent.click(screen.getByRole("button", { name: /nova série/i }));

    expect(screen.getByText("Tipo de documento *")).toBeInTheDocument();
    expect(screen.getByLabelText("Ano fiscal *")).toHaveValue(ano);
    expect(screen.getByLabelText("Estabelecimento *")).toHaveValue("LOJA1");
    expect(screen.queryByLabelText(/código da série/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/primeiro número/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/último número/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /pedir série à agt/i }));
    await waitFor(() =>
      expect(api.createInvoiceSeries).toHaveBeenCalledWith({ document_type: "FR", fiscal_year: ano, establishment: "LOJA1" }),
    );
  });
});
