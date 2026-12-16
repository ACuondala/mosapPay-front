import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Anomalias from "./Anomalias";

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/integrations/api/client", async (orig) => {
  const actual = await orig<typeof import("@/integrations/api/client")>();
  return { ...actual, api: { ...actual.api, ...http } };
});

const anomaly = (over: Record<string, unknown> = {}) => ({
  anomaly_type: "telefone_partilhado", severity: "media", anomaly_key: "923111111|abc", farmer_id: "f1",
  farmer_code: "AGR-003", farmer_name: "Ana Silva", province_id: "p1", province: "Huambo", municipality: "Caála",
  school: null, details: { phone: "923111111", group_size: 2 }, related_codes: ["AGR-004"],
  resolved: false, resolved_as: null, resolved_notes: null, resolved_by: null, resolved_at: null, ...over,
});

const page = (n: number, last: number) => ({
  data: [anomaly({ farmer_code: `AGR-00${n}`, farmer_name: `Produtor ${n}` })],
  meta: { current_page: n, last_page: last, per_page: 50, total: 51, from: n, to: n, tiers: [200000, 301760, 915840] },
  counts: { duplicado: 3, saldo_negativo: 0, valor_fora_escalao: 0, telefone_partilhado: 48, bi_partilhado: 0 },
  provinces: [{ id: "p1", name: "Huambo" }],
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><Anomalias /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Anomalias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockImplementation(async (_path: string, params: { page: number }) => page(params.page, 2));
  });

  it("lê as anomalias paginadas da API e pede a página seguinte ao servidor", async () => {
    renderPage();

    expect((await screen.findAllByText("Produtor 1")).length).toBeGreaterThan(0);
    expect(http.get).toHaveBeenCalledWith("/farmer-anomalies", expect.objectContaining({ page: 1, per_page: 50, include_resolved: 0 }));
    expect(screen.getByText("48")).toBeInTheDocument();
    expect(screen.getAllByText(/Telefone 923111111 partilhado por 2 produtores/).length).toBeGreaterThan(0);

    await userEvent.click(screen.getAllByRole("button").find((b) => b.querySelector(".lucide-chevron-right"))!);

    await waitFor(() =>
      expect(http.get).toHaveBeenCalledWith("/farmer-anomalies", expect.objectContaining({ page: 2 })),
    );
    expect((await screen.findAllByText("Produtor 2")).length).toBeGreaterThan(0);
  });
});
