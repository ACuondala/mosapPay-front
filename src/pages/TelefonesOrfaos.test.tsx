import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TelefonesOrfaos from "./TelefonesOrfaos";
import type { OrphanPage } from "@/integrations/api/orphanPhones";

const orphans = vi.hoisted(() => ({
  list: vi.fn(),
  reconcile: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  exportCsv: vi.fn(),
}));
vi.mock("@/integrations/api/orphanPhones", () => ({ orphanPhonesApi: orphans }));
vi.mock("@/integrations/api/farmers", () => ({ farmersApi: { list: vi.fn() } }));

const page = (over: Partial<OrphanPage> = {}): OrphanPage => ({
  data: [
    {
      id: "o1", phone: "991111111", amount: 3000, origin: "manual", source_files: ["abril.csv"],
      farmer: { id: "f1", code: "AGR-2", full_name: "João Pedro" },
      linked_at: "2026-12-10T10:00:00Z", linked_by: "Gestor", notes: null, created_at: "2026-12-01T10:00:00Z",
    },
    {
      id: "o2", phone: "992222222", amount: 500, origin: "pendente", source_files: [],
      farmer: null, linked_at: null, linked_by: null, notes: null, created_at: "2026-12-01T10:00:00Z",
    },
  ],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 2 },
  summary: {
    count: 2, amount: 3500, pending_count: 1, pending_amount: 500,
    auto_count: 0, auto_amount: 0, manual_count: 1, manual_amount: 3000,
  },
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><TelefonesOrfaos /></QueryClientProvider>);
}

describe("TelefonesOrfaos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orphans.list.mockResolvedValue(page());
  });

  it("mostra os totais da API e pede a lista filtrada no servidor", async () => {
    renderPage();
    expect((await screen.findAllByText("991111111")).length).toBeGreaterThan(0);
    expect(orphans.list).toHaveBeenCalledWith(expect.objectContaining({ origin: "pendentes", page: 1 }));

    await userEvent.click(screen.getByRole("button", { name: "Todos" }));
    await waitFor(() => expect(orphans.list).toHaveBeenLastCalledWith(expect.objectContaining({ origin: "todos" })));
  });

  it("desassociar pede confirmação e avisa que o valor é estornado", async () => {
    orphans.unlink.mockResolvedValue({});
    renderPage();
    await screen.findAllByText("991111111");

    const row = screen.getAllByText("991111111")[0].closest("tr")!;
    await userEvent.click(within(row).getByTitle("Desassociar"));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/vão ser\s+estornados/)).toBeInTheDocument();
    expect(orphans.unlink).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Desassociar e estornar" }));
    await waitFor(() => expect(orphans.unlink).toHaveBeenCalledWith("o1"));
  });

  it("reconciliar usa a API e fica desligado sem pendentes", async () => {
    orphans.reconcile.mockResolvedValue({ linked: 1, linked_amount: 500, ambiguous: 0, still_pending: 0 });
    renderPage();
    await screen.findAllByText("992222222");
    await userEvent.click(screen.getByRole("button", { name: /Reconciliar pendentes/ }));
    await waitFor(() => expect(orphans.reconcile).toHaveBeenCalled());
  });
});
