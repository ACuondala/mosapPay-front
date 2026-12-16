import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import RevisaoProvincias from "./RevisaoProvincias";
import type { ApiProvinceReview } from "@/integrations/api/provinceReviews";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock("@/integrations/api/lookups", () => ({
  lookupsApi: { provinces: vi.fn().mockResolvedValue([{ id: "p1", name: "Huambo" }]) },
}));
const reviews = vi.hoisted(() => ({
  list: vi.fn(), show: vi.fn(), generate: vi.fn(), update: vi.fn(), apply: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/integrations/api/provinceReviews", () => ({ provinceReviewsApi: reviews }));

const stats = { total: 1, valid: 1, changed: 0, stripped_244: 0, stripped_leading_zero: 0, padded_or_trimmed: 0, invalid_prefix: 0, too_short: 0, empty: 0 };

const review = (over: Partial<ApiProvinceReview> = {}, blocked: string[] = []): ApiProvinceReview => ({
  id: "r1",
  province: { id: "p1", name: "Huambo" },
  files: [{ name: "abril.csv", bulk_plan_id: "BP1", success_count: 2, total_amount: 15000 }],
  confirmed_duplicates: [],
  total_farmers: 2, phones_normalized: 2, matched_count: 1, orphan_count: 1, duplicate_pairs_count: blocked.length,
  total_csv_amount: 15000, total_matched_amount: 10000, total_orphan_amount: 5000,
  notes: null, generated_by: "Gestor", generated_at: "2026-12-14T10:00:00Z",
  applied_by: null, applied_at: null, applied_summary: null,
  payload: {
    totals: { farmers: 2, received: 0, spent: 0, balance: 0, orphan_phones: 1, ambiguous_rows: 0 },
    eca_rows: [{ eca: "ECA Caála", municipality: "Caála", farmers: 2, received: 0, spent: 0, balance: 0 }],
    files: [{
      name: "abril.csv", bulk_plan_id: "BP1", plan_name: null, row_count: 2, success_count: 2, total_amount: 15000,
      unit_amount: null, issues: [], phone_stats: stats, flagged: blocked.length > 0, included: blocked.length === 0,
    }],
    duplicate_checks: blocked.map((f) => ({ kind: "already_applied" as const, file_a: "x.csv", file_b: f, flagged_file: f, matching: 0, reason: "Bulk Plan ID BP1 já aplicado" })),
    diff_rows: [{ file: "abril.csv", rows: 2, matched: 1, matched_amount: 10000, orphans: 1, orphans_amount: 5000 }],
    top_orphans: [{ phone: "991111111", amount: 5000, files: ["abril.csv"], already_orphan: false }],
    phone_stats: { csv: stats, farmers: stats },
    blocked_files: blocked,
  },
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><RevisaoProvincias /></QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("RevisaoProvincias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reviews.list.mockResolvedValue({ data: [review()], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } });
  });

  it("abrir uma revisão mostra os números da API e aplicar exige escrever APLICAR", async () => {
    reviews.show.mockResolvedValue(review());
    reviews.apply.mockResolvedValue({
      summary: { files: ["abril.csv"], farmers_credited: 1, credited_amount: 10000, orphan_phones: 1, orphan_amount: 5000, credited_to_linked_orphans: 0, auto_linked: 0, auto_linked_amount: 0, ambiguous: 0, still_pending: 1 },
      review: review({ applied_at: "2026-12-14T11:00:00Z", applied_by: "Gestor" }),
    });
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: "Abrir" }));
    expect(await screen.findByText(/2\. Revisão de Huambo/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Aplicar à base de dados/ }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Aplicar" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByPlaceholderText("APLICAR"), "aplicar");
    await userEvent.click(confirm);

    await waitFor(() => expect(reviews.apply).toHaveBeenCalledWith("r1"));
    expect(await screen.findByText("Revisão aplicada")).toBeInTheDocument();
  });

  it("com duplicados por decidir não deixa aplicar", async () => {
    reviews.show.mockResolvedValue(review({}, ["abril.csv"]));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Abrir" }));

    expect(await screen.findByText("Duplicados por decidir")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Aplicar à base de dados/ })).toBeDisabled();
    expect(screen.getByText("Já aplicado")).toBeInTheDocument();
  });

  it("pagina os saldos por ECA (20 por página) e mantém o total de todas", async () => {
    const base = review();
    const ecas = Array.from({ length: 25 }, (_, i) => ({
      eca: `ECA ${String(i + 1).padStart(2, "0")}`, municipality: "Caála", farmers: 1, received: 100, spent: 0, balance: 100,
    }));
    reviews.show.mockResolvedValue({
      ...base,
      payload: { ...base.payload!, eca_rows: ecas, totals: { ...base.payload!.totals, farmers: 25, received: 2500, balance: 2500 } },
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Abrir" }));

    expect(await screen.findByText("ECA 20")).toBeInTheDocument();
    expect(screen.queryByText("ECA 21")).not.toBeInTheDocument();
    expect(screen.getByText("1–20 de 25")).toBeInTheDocument();
    expect(screen.getByText("Total (todas as ECAs)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Página seguinte" }));
    expect(await screen.findByText("ECA 25")).toBeInTheDocument();
    expect(screen.queryByText("ECA 01")).not.toBeInTheDocument();
    expect(screen.getByText("21–25 de 25")).toBeInTheDocument();
  });
});
