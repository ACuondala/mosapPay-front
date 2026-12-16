import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/integrations/api/client";
import { DEMO_FILTERS, DEMO_REPORT } from "@/components/mosap3pay-reports/demoReport";
import { ChangeBadge } from "@/components/mosap3pay-reports/ReportSections";
import Mosap3PayRelatorios from "./Mosap3PayRelatorios";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const api = vi.hoisted(() => ({ filters: vi.fn(), report: vi.fn() }));
vi.mock("@/integrations/api/mosap3payReports", () => ({ mosap3payReportsApi: api }));

const exporters = vi.hoisted(() => ({ xlsx: vi.fn(), pdf: vi.fn(() => true) }));
vi.mock("@/components/mosap3pay-reports/exportReport", async (orig) => ({
  ...(await orig<typeof import("@/components/mosap3pay-reports/exportReport")>()),
  exportReportXlsx: exporters.xlsx,
  exportReportPdf: exporters.pdf,
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Mosap3PayRelatorios />
    </QueryClientProvider>,
  );
}

const real = { ...DEMO_REPORT, generated_by: "Admin", period: { ...DEMO_REPORT.period, label: "Ano 2026" } };

describe("Mosap3PayRelatorios", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mostra KPIs, análise e exporta o relatório da API", async () => {
    api.filters.mockResolvedValue(DEMO_FILTERS);
    api.report.mockResolvedValue(real);
    renderPage();

    expect(await screen.findByText("Receita bruta")).toBeInTheDocument();
    expect(screen.getByText("Análise automática")).toBeInTheDocument();
    expect(screen.getByText("Crescimento")).toBeInTheDocument();
    expect(api.report).toHaveBeenCalledWith(
      expect.objectContaining({ year: new Date().getFullYear(), period: "all", compare: "previous_period" }),
    );

    fireEvent.click(screen.getByRole("button", { name: /excel/i }));
    expect(exporters.xlsx).toHaveBeenCalledWith(real);
    fireEvent.click(screen.getByRole("button", { name: /pdf/i }));
    expect(exporters.pdf).toHaveBeenCalledWith(real);
  });

  it("sem módulo de vendas na API mostra 'em preparação' e permite pré-visualizar sem exportar", async () => {
    const notFound = new ApiError("Não encontrado", 404, {});
    api.filters.mockRejectedValue(notFound);
    api.report.mockRejectedValue(notFound);
    renderPage();

    expect(await screen.findByText(/em preparação/i)).toBeInTheDocument();
    expect(screen.queryByText("Receita bruta")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dados de exemplo/i }));
    expect(screen.getByText(/dados fictícios/i)).toBeInTheDocument();
    expect(screen.getByText("Receita bruta")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /excel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /pdf/i })).toBeDisabled();
  });
});

describe("ChangeBadge", () => {
  it("pinta a subida de notas de crédito como má", () => {
    const { container } = render(<ChangeBadge change={50} higherIsBetter={false} />);
    expect(container.firstChild).toHaveClass("text-red-700");
  });

  it("indica quando não há comparação", () => {
    render(<ChangeBadge change={null} />);
    expect(screen.getByText("sem comparação")).toBeInTheDocument();
  });
});
