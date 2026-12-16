import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const series = vi.hoisted(() => vi.fn());
vi.mock("@/features/vendas/api", async (orig) => ({
  ...(await orig<typeof import("@/features/vendas/api")>()),
  backofficeVendasApi: { series },
}));
vi.mock("@/integrations/api/suppliers", () => ({
  suppliersApi: { list: vi.fn().mockResolvedValue({ data: [{ id: "s1", name: "Agro Lda" }] }) },
}));

import Mosap3PayConfiguracoes from "./Mosap3PayConfiguracoes";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Mosap3PayConfiguracoes />
    </QueryClientProvider>,
  );
}

describe("Mosap3PayConfiguracoes (séries, só consulta)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lista as séries dos fornecedores vindas da API e não permite criar nem fechar", async () => {
    series.mockResolvedValue([
      {
        id: 1, supplier_id: "s1", supplier: { id: "s1", name: "Agro Lda", nif: "5000000000" }, document_type: "FR",
        series: "FR6126S7785N", establishment: "SEDE", fiscal_year: 2026, counter: 4, first_number: null, last_number: null,
        authorized_quantity: null, status: "ativa", created_at: null,
      },
    ]);
    renderPage();

    expect(await screen.findByText("FR6126S7785N")).toBeInTheDocument();
    expect(screen.getByText("1 série(s) · 1 activa(s).", { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nova série|fechar|registar/i })).not.toBeInTheDocument();
  });

  it("filtra no servidor e mostra estado vazio", async () => {
    series.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Nenhuma série")).toBeInTheDocument();
    expect(series).toHaveBeenCalledWith({ supplier_id: undefined, tipo: undefined, ano: undefined, estado: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(series).toHaveBeenCalledTimes(2));
  });
});
