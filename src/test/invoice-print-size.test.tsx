/**
 * A pré-visualização acompanha o papel escolhido (A4, 80mm, 58mm) e o botão
 * imprime exactamente esse conteúdo, com o tamanho de página do papel.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InvoicePDF, type InvoiceData } from "@/components/InvoicePDF";

const invoice: InvoiceData = {
  sale_code: "S-001",
  invoice_number: "FR FR6126S9884N/1",
  document_type: "FR",
  created_at: "2026-06-04T10:00:00.000Z",
  farmer_name: "João Teste",
  farmer_code: "AGRI-0001",
  farmer_phone: "923000000",
  patec_label: "PT-01 Cooperativa",
  supplier_name: "Loja Teste",
  supplier_nif: "5417000000",
  subtotal: 1000,
  iva_total: 140,
  total: 1140,
  payment_method: "unitel_money",
  payment_status: "pago",
  items: [{ product_name: "Adubo NPK", quantity: 2, unit_price: 500, iva_rate: 14, iva_amount: 140, line_total: 1140 }],
};

function fakePrintWindow() {
  let html = "";
  const win = {
    document: {
      write: (s: string) => { html += s; },
      close: vi.fn(),
      images: [],
      body: { scrollHeight: 600 },
      documentElement: { scrollHeight: 600 },
      head: { appendChild: (el: HTMLStyleElement) => { html += el.textContent; } },
      createElement: () => ({ textContent: "" }),
    },
    focus: vi.fn(),
    print: vi.fn(),
  };
  return { win, html: () => html };
}

describe("InvoicePDF — impressão por tamanho de papel", () => {
  beforeEach(() => localStorage.clear());

  it("talão 80mm: pré-visualização térmica com os dados do adquirente e página de 80mm", async () => {
    localStorage.setItem("mosap3_print_size", "80mm");
    const { win, html } = fakePrintWindow();
    vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);

    render(<InvoicePDF data={invoice} qrContent="https://quiosqueagt.minfin.gov.ao/x" />);

    expect(screen.getByLabelText(/papel térmico de 80mm/)).toBeInTheDocument();
    expect(screen.getByText("Tel: 923000000")).toBeInTheDocument();
    expect(screen.getByText("PT-01 Cooperativa")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Imprimir/ }));
    const out = html();
    expect(out).toContain("size: 80mm");
    expect(out).toContain("width: 72mm");
    expect(out).toContain("Adubo NPK");
    expect(out).toContain("Tel: 923000000");
    expect(out).toContain("<svg");

    // Antes de imprimir, a página passa a ter o comprimento do talão.
    await vi.waitFor(() => expect(win.print).toHaveBeenCalled());
    expect(html()).toMatch(/size: 80mm \d+mm/);
  });

  it("talão 58mm: área imprimível de 48mm", async () => {
    localStorage.setItem("mosap3_print_size", "58mm");
    const { win, html } = fakePrintWindow();
    vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);

    render(<InvoicePDF data={invoice} qrContent="" />);
    fireEvent.click(screen.getByRole("button", { name: /Imprimir/ }));

    expect(html()).toContain("size: 58mm");
    expect(html()).toContain("width: 48mm");
    await vi.waitFor(() => expect(win.print).toHaveBeenCalled());
  });

  it("A4: imprime a factura completa em página A4", async () => {
    const { win, html } = fakePrintWindow();
    vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);

    render(<InvoicePDF data={invoice} qrContent="" />);
    expect(screen.queryByLabelText(/papel térmico/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Imprimir/ }));

    expect(html()).toContain("size: A4");
    expect(html()).toContain("Total Ilíquido");
    expect(html()).toContain("Adubo NPK");
    await vi.waitFor(() => expect(win.print).toHaveBeenCalled());
  });
});

describe("InvoicePDF — recibo (RC)", () => {
  it("mostra a factura liquidada e o valor recebido, sem linhas de produtos", () => {
    render(
      <InvoicePDF
        data={{
          ...invoice,
          invoice_number: "RC RC6126S1N/7",
          document_type: "RC",
          subtotal: 131578.95,
          iva_total: 18421.05,
          total: 150000,
          items: [],
          receipt: { source_document_no: "FT FT6126S1N/3", source_document_date: "2026-12-22", amount: 150000 },
        }}
        qrContent=""
      />,
    );
    expect(screen.getByText("FT FT6126S1N/3")).toBeInTheDocument();
    expect(screen.getByText("Total recebido")).toBeInTheDocument();
    expect(screen.queryByText("Total Ilíquido")).not.toBeInTheDocument();
  });
});
