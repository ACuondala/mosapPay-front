import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Printer, Download } from "lucide-react";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { API_URL } from "@/integrations/api/client";

type PrintSize = "a4" | "80mm" | "58mm";

const PRINT_SIZE_LABELS: Record<PrintSize, string> = {
  a4: "A4",
  "80mm": "Térmico 80mm",
  "58mm": "Térmico 58mm",
};

interface InvoiceItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  iva_rate?: number;
  iva_amount: number;
  line_total: number;
}

interface InvoiceData {
  sale_code: string;
  invoice_number?: string;
  invoice_id?: string;
  document_type?: string;
  created_at: string;
  farmer_name: string;
  farmer_code: string;
  farmer_phone?: string | null;
  patec_number?: number | null;
  patec_code?: string | null;
  patec_label?: string | null;
  patec_valid_until?: string | null;
  parcel_size_label?: string | null;
  supplier_name?: string;
  supplier_nif?: string;
  subtotal: number;
  iva_total: number;
  total: number;
  payment_method: string;
  payment_status: string;
  items: InvoiceItem[];
}

/** Rótulo do tipo de documento AGT — cabeçalho e "Nº:" da factura impressa */
const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  FT: "FACTURA",
  FR: "FACTURA / RECIBO",
  NC: "NOTA DE CRÉDITO",
  RC: "RECIBO",
};

/** Rótulo do tipo de documento — título da janela/separador de impressão */
const DOCUMENT_TYPE_TITLE_LABELS: Record<string, string> = {
  FT: "Factura",
  FR: "Factura-Recibo",
  NC: "Nota de Crédito",
  RC: "Recibo",
};

const formatKz = (n: number) =>
  `${n.toLocaleString("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Kz`;

const formatQty = (n: number) =>
  n.toLocaleString("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const thStyle = (align: "left" | "right" = "left"): React.CSSProperties => ({
  background: "#1a6b3c", color: "white", padding: "8px 10px", textAlign: align, fontSize: 10, textTransform: "uppercase",
});

const tdStyle = (align: "left" | "right" = "left"): React.CSSProperties => ({
  padding: "7px 10px", borderBottom: "1px solid #eee", textAlign: align,
});

/** Quebra do Imposto/IVA por taxa (Incidência = base tributável, Valor = IVA) —
 * formato AGT: uma linha por taxa distinta presente nos artigos. */
function computeIvaBreakdown(items: InvoiceItem[]): Array<[number, { incidencia: number; valor: number }]> {
  const map = new Map<number, { incidencia: number; valor: number }>();
  items.forEach((item) => {
    const rate = Math.round(Number(item.iva_rate ?? 0));
    const acc = map.get(rate) ?? { incidencia: 0, valor: 0 };
    acc.incidencia += Number(item.unit_price) * Number(item.quantity);
    acc.valor += Number(item.iva_amount);
    map.set(rate, acc);
  });
  return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  unitel_money: "Unitel Money",
  numerario: "Numerário",
  cartao: "Cartão",
  transferencia: "Transferência",
};

/** Shape da factura AGT real (tabelas invoices/invoice_lines), quando já existe para a venda. */
interface InvoiceRecord {
  id: string;
  document_no: string;
  document_type: string;
  subtotal: number | string;
  vat_amount: number | string;
  total: number | string;
  company?: { name: string; nif: string };
  lines?: Array<{
    description: string;
    quantity: number | string;
    unit_price_base: number | string;
    tax_percentage: number | string;
    tax_contribution: number | string;
    line_gross: number | string;
  }>;
}

/**
 * Sobrepõe os dados da factura AGT real (quando já existe) aos dados
 * provisórios construídos a partir da venda — para que a factura impressa
 * reflicta sempre invoices/invoice_lines, e não apenas o carrinho/pos_sale.
 */
function mergeInvoiceRecord(base: InvoiceData, record?: InvoiceRecord | null): InvoiceData {
  if (!record) return base;

  return {
    ...base,
    invoice_number: record.document_no,
    invoice_id: record.id,
    document_type: record.document_type,
    subtotal: Number(record.subtotal),
    iva_total: Number(record.vat_amount),
    total: Number(record.total),
    payment_status: "pago",
    items: (record.lines ?? []).map((l) => ({
      product_name: l.description,
      quantity: Number(l.quantity),
      unit_price: Number(l.unit_price_base),
      iva_rate: Number(l.tax_percentage),
      iva_amount: Number(l.tax_contribution),
      line_total: Number(l.line_gross),
    })),
  };
}

/** Generate SHA-256 hash for AGT fiscal compliance */
async function generateFiscalHash(data: InvoiceData): Promise<string> {
  const payload = [
    data.sale_code,
    data.created_at,
    data.total.toFixed(2),
    data.farmer_code,
    data.supplier_nif || "000000000",
  ].join(";");

  const encoder = new TextEncoder();
  const buffer = await crypto.subtle.digest("SHA-256", encoder.encode(payload));
  const hashArray = Array.from(new Uint8Array(buffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Build QR code content per AGT format */
function buildQRContent(data: InvoiceData, hash: string): string {
  const lines = [
    `A:${data.supplier_nif || "000000000"}`,
    `B:${data.supplier_name || "MOSAP3Pay"}`,
    `C:${data.farmer_code}`,
    `D:FT`,
    `E:N`,
    `F:${new Date(data.created_at).toISOString().slice(0, 10)}`,
    `G:${data.invoice_number || `FT ${data.sale_code}`}`,
    `H:${data.invoice_number || data.sale_code}`,
    `I1:AO`,
    `I7:${data.subtotal.toFixed(2)}`,
    `I8:${data.iva_total.toFixed(2)}`,
    `N:${data.iva_total.toFixed(2)}`,
    `O:${data.total.toFixed(2)}`,
    `Q:${hash.substring(0, 4)}`,
    `R:0`,
  ];
  return lines.join("*");
}

/**
 * O QR (e o logo) só carregam depois de `document.write`, com um pedido de
 * rede novo (sem cache, a janela é em branco) — um timeout fixo chegava a
 * imprimir antes da imagem carregar, saindo em branco. Espera pelos
 * "load"/"error" reais das imagens, com um limite de segurança para nunca
 * bloquear a impressão indefinidamente.
 */
function printAfterImagesLoad(printWindow: Window): void {
  let printed = false;
  const doPrint = () => {
    if (printed) return;
    printed = true;
    printWindow.print();
  };

  setTimeout(() => {
    const images = Array.from(printWindow.document.images);
    const pending = images.filter((img) => !img.complete);

    if (pending.length === 0) {
      doPrint();
      return;
    }

    let remaining = pending.length;
    pending.forEach((img) => {
      const onSettle = () => {
        remaining -= 1;
        if (remaining <= 0) doPrint();
      };
      img.addEventListener("load", onSettle, { once: true });
      img.addEventListener("error", onSettle, { once: true });
    });

    setTimeout(doPrint, 5000);
  }, 50);
}

/** HTML compacto de talão térmico (80mm/58mm) — layout de coluna única, nada a ver com o A4. */
function buildThermalHtml(data: InvoiceData, docLabel: string, qrImgSrc: string, widthMm: 80 | 58): string {
  const dateFormatted = new Date(data.created_at).toLocaleString("pt-AO", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const fontBase = widthMm === 58 ? 10 : 11;
  const qrSize = widthMm === 58 ? 100 : 130;

  const itemsHtml = data.items.map((item, i) => `
    <div class="item">
      <div class="item-name">${String(i + 1).padStart(5, "0")} ${item.product_name}</div>
      <div class="item-line">
        <span>${formatQty(Number(item.quantity))} x ${formatKz(Number(item.unit_price))}</span>
        <span>${formatKz(Number(item.unit_price) * Number(item.quantity))}</span>
      </div>
      <div class="item-line item-sub">
        <span>Imposto ${Math.round(Number(item.iva_rate ?? 0))}% · Desc. ${formatKz(0)}</span>
      </div>
    </div>
  `).join("");

  const ivaBreakdown = computeIvaBreakdown(data.items);
  const ivaBreakdownHtml = ivaBreakdown.map(([rate, g]) => `
    <div class="totals-row"><span>Taxa</span><span>${rate}%</span></div>
    <div class="totals-row"><span>Incidência</span><span>${formatKz(g.incidencia)}</span></div>
    <div class="totals-row"><span>Valor</span><span>${formatKz(g.valor)}</span></div>
  `).join("");

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${docLabel} ${data.sale_code}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Courier New', monospace; font-size: ${fontBase}px; color: #000; width: ${widthMm}mm; padding: 3mm; }
        .center { text-align: center; }
        .right { text-align: right; }
        .bold { font-weight: 700; }
        .logo { height: 28px; margin-bottom: 4px; }
        .divider { border-top: 1px dashed #000; margin: 6px 0; }
        .row { display: flex; justify-content: space-between; }
        .item { margin: 4px 0; }
        .item-name { word-break: break-word; }
        .item-line { display: flex; justify-content: space-between; font-size: ${fontBase - 1}px; }
        .item-sub { color: #555; font-size: ${fontBase - 2}px; }
        .section-title { font-weight: 700; margin: 4px 0 2px; }
        .totals-row { display: flex; justify-content: space-between; padding: 1px 0; }
        .totals-row.total { font-size: ${fontBase + 2}px; font-weight: 700; }
        .qr-wrap { margin: 6px auto; text-align: center; }
        .qr-wrap img { width: ${qrSize}px; height: ${qrSize}px; }
        .footer-text { font-size: ${fontBase - 3}px; text-align: center; color: #333; }
        @media print { @page { size: ${widthMm}mm auto; margin: 0; } body { width: ${widthMm}mm; } }
      </style>
    </head>
    <body>
      <div class="center">
        <img class="logo" src="${mosapLogo}" alt="MOSAP3" />
        <div class="bold">${data.supplier_name || "MOSAP3Pay"}</div>
        <div>NIF: ${data.supplier_nif || "—"}</div>
      </div>
      <div class="divider"></div>
      <div class="bold center">${docLabel}</div>
      <div class="center">Nº: ${data.invoice_number || data.sale_code}</div>
      <div class="center">${dateFormatted}</div>
      <div class="divider"></div>
      <div>Cliente: ${data.farmer_name}</div>
      <div>Código: ${data.farmer_code}</div>
      <div class="divider"></div>
      ${itemsHtml}
      <div class="divider"></div>
      <div class="section-title">Imposto/IVA</div>
      ${ivaBreakdownHtml}
      <div class="divider"></div>
      <div class="section-title">Sumário</div>
      <div class="totals-row"><span>Total Ilíquido</span><span>${formatKz(data.subtotal)}</span></div>
      <div class="totals-row"><span>Desconto</span><span>${formatKz(0)}</span></div>
      <div class="totals-row"><span>Valor Líquido</span><span>${formatKz(data.subtotal)}</span></div>
      <div class="totals-row"><span>Imposto/IVA</span><span>${formatKz(data.iva_total)}</span></div>
      <div class="totals-row total"><span>Total</span><span>${formatKz(data.total)}</span></div>
      <div class="divider"></div>
      <div>Método: ${PAYMENT_METHOD_LABELS[data.payment_method] ?? data.payment_method}</div>
      <div>Estado: ${data.payment_status.toUpperCase()}</div>
      ${qrImgSrc ? `<div class="qr-wrap"><img src="${qrImgSrc}" alt="QR AGT" /></div>` : ""}
      <div class="footer-text">Emitido por programa validado n.º FE/375/AGT/2026|Mosap Pay</div>
      <div class="footer-text">© 2026 Mosap 3</div>
    </body>
    </html>
  `;
}

export const InvoicePDF = ({
  data,
  qrContent,
}: {
  data: InvoiceData;
  qrContent: string;
}) => {
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [printSize, setPrintSize] = useState<PrintSize>("a4");

  const qrImgSrc = data.invoice_id ? `${API_URL}/invoices/${data.invoice_id}/qrcode` : "";
  const printDocLabel = DOCUMENT_TYPE_TITLE_LABELS[data.document_type ?? "FT"] ?? "Factura";

  const handlePrint = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    if (printSize !== "a4") {
      printWindow.document.write(buildThermalHtml(data, printDocLabel, qrImgSrc, printSize === "80mm" ? 80 : 58));
      printWindow.document.close();
      printAfterImagesLoad(printWindow);
      return;
    }

    const content = invoiceRef.current;
    if (!content) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${printDocLabel} ${data.sale_code}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #1a1a1a; padding: 20mm; }
          .invoice { max-width: 210mm; margin: 0 auto; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; padding-bottom: 15px; border-bottom: 2px solid #1a6b3c; }
          .header-left img { height: 40px; margin-bottom: 6px; }
          .header-left h1 { font-size: 18px; color: #1a6b3c; }
          .header-left p { font-size: 10px; color: #666; }
          .header-right { text-align: right; }
          .header-right .doc-type { font-size: 14px; font-weight: 700; color: #1a6b3c; }
          .header-right .doc-number { font-size: 11px; font-family: monospace; margin-top: 2px; }
          .header-right .doc-date { font-size: 10px; color: #666; margin-top: 2px; }
          .parties { display: flex; justify-content: space-between; margin-bottom: 20px; }
          .party { flex: 1; padding: 10px; background: #f8f9fa; border-radius: 6px; }
          .party:first-child { margin-right: 10px; }
          .party h3 { font-size: 9px; text-transform: uppercase; color: #888; letter-spacing: 0.5px; margin-bottom: 4px; }
          .party p { font-size: 11px; margin: 1px 0; }
          .party .name { font-weight: 600; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
          th { background: #1a6b3c; color: white; padding: 8px 10px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
          th:last-child, td:last-child { text-align: right; }
          th:nth-child(3), td:nth-child(3), th:nth-child(4), td:nth-child(4) { text-align: right; }
          td { padding: 7px 10px; border-bottom: 1px solid #eee; font-size: 11px; }
          tr:nth-child(even) td { background: #fafafa; }
          .totals { display: flex; justify-content: flex-end; margin-bottom: 20px; }
          .totals-box { min-width: 220px; }
          .totals-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 11px; }
          .totals-row.total { font-size: 14px; font-weight: 700; border-top: 2px solid #1a6b3c; padding-top: 8px; margin-top: 4px; color: #1a6b3c; }
          .footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 30px; padding-top: 15px; border-top: 1px solid #ddd; }
          .qr-section { display: flex; align-items: center; gap: 12px; }
          .qr-section svg { border: 1px solid #ddd; padding: 4px; }
          .hash-info { font-size: 8px; color: #999; font-family: monospace; word-break: break-all; max-width: 200px; }
          .fiscal-info { text-align: right; font-size: 9px; color: #888; }
          .fiscal-info p { margin: 1px 0; }
          .payment-badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 600; }
          .payment-paid { background: #d4edda; color: #155724; }
          .payment-pending { background: #fff3cd; color: #856404; }
          @media print { body { padding: 10mm; } @page { size: A4; margin: 10mm; } }
        </style>
      </head>
      <body>${content.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    printAfterImagesLoad(printWindow);
  };

  const docLabel = DOCUMENT_TYPE_LABELS[data.document_type ?? "FT"] ?? "FACTURA";

  const dateFormatted = new Date(data.created_at).toLocaleDateString("pt-AO", {
    day: "2-digit", month: "2-digit", year: "numeric",
  });
  const timeFormatted = new Date(data.created_at).toLocaleTimeString("pt-AO", {
    hour: "2-digit", minute: "2-digit",
  });

  const ivaBreakdown = computeIvaBreakdown(data.items);

  return (
    <div className="space-y-3">
      {/* Print/Download buttons */}
      <div className="flex gap-2 justify-end print:hidden">
        <Select value={printSize} onValueChange={(v) => setPrintSize(v as PrintSize)}>
          <SelectTrigger className="w-[150px] h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(PRINT_SIZE_LABELS) as PrintSize[]).map((size) => (
              <SelectItem key={size} value={size}>{PRINT_SIZE_LABELS[size]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={handlePrint}> 
          <Printer className="h-4 w-4 mr-1" /> Imprimir Factura
        </Button>
      </div>

      {/* Invoice preview */}
      <div ref={invoiceRef} className="bg-white text-foreground rounded-lg border p-6 text-xs" style={{ fontFamily: "'Segoe UI', Arial, sans-serif", color: "#1a1a1a" }}>
        <div className="invoice">
          {/* Header */}
          <div className="header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, paddingBottom: 15, borderBottom: "2px solid #1a6b3c" }}>
            <div className="header-left">
              <img src={mosapLogo} alt="MOSAP3" style={{ height: LOGO_SIZES.invoicePx, marginBottom: 6 }} />
              <h1 style={{ fontSize: 18, color: "#1a6b3c", fontWeight: 700 }}>MOSAP3Pay</h1>
              <p style={{ fontSize: 10, color: "#666" }}>Sistema de Gestão de Vendas Agrícolas</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#1a6b3c" }}>{docLabel}</div>
              <div style={{ fontSize: 13, fontFamily: "monospace", marginTop: 2, fontWeight: 700 }}>
                {docLabel} Nº: {data.invoice_number || data.sale_code}
              </div>
              <div style={{ fontSize: 10, color: "#666", marginTop: 2 }}>{dateFormatted} às {timeFormatted}</div>
            </div>
          </div>

          {/* Parties */}
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20, gap: 10 }}>
            <div style={{ flex: 1, padding: 10, background: "#f8f9fa", borderRadius: 6 }}>
              <h3 style={{ fontSize: 9, textTransform: "uppercase", color: "#888", letterSpacing: 0.5, marginBottom: 4 }}>Emitente</h3>
              <p style={{ fontWeight: 600 }}>{data.supplier_name || "MOSAP3Pay"}</p>
              <p>NIF: {data.supplier_nif || "—"}</p>
            </div>
            <div style={{ flex: 1, padding: 10, background: "#f8f9fa", borderRadius: 6 }}>
              <h3 style={{ fontSize: 9, textTransform: "uppercase", color: "#888", letterSpacing: 0.5, marginBottom: 4 }}>Adquirente</h3>
              <p style={{ fontWeight: 600 }}>{data.farmer_name}</p>
              <p>Código: {data.farmer_code}</p>
              {data.farmer_phone && <p>Tel: {data.farmer_phone}</p>}
              {(data.patec_label || data.patec_number) && <p>{data.patec_label || `PATEC ${data.patec_number}${data.patec_code ? ` — ${data.patec_code}` : ""}`}</p>}
              {data.patec_valid_until && <p>Válido até: {new Date(data.patec_valid_until).toLocaleDateString("pt-AO")}</p>}
              {data.parcel_size_label && <p>Parcela: {data.parcel_size_label}</p>}
            </div>
          </div>

          {/* Items table */}
          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 15 }}>
            <thead>
              <tr>
                <th style={thStyle("left")}>Código</th>
                <th style={thStyle("left")}>Descrição</th>
                <th style={thStyle("right")}>Preço Uni.</th>
                <th style={thStyle("right")}>Qtd.</th>
                <th style={thStyle("right")}>Imposto%</th>
                <th style={thStyle("right")}>Desconto</th>
                <th style={thStyle("right")}>Total Ilíquido</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item, i) => (
                <tr key={i}>
                  <td style={tdStyle()}>{String(i + 1).padStart(5, "0")}</td>
                  <td style={tdStyle()}>{item.product_name}</td>
                  <td style={tdStyle("right")}>{formatKz(Number(item.unit_price))}</td>
                  <td style={tdStyle("right")}>{formatQty(Number(item.quantity))}</td>
                  <td style={tdStyle("right")}>{Math.round(Number(item.iva_rate ?? 0))}</td>
                  <td style={tdStyle("right")}>{formatKz(0)}</td>
                  <td style={tdStyle("right")}>{formatKz(Number(item.unit_price) * Number(item.quantity))}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Imposto/IVA */}
          <div style={{ marginBottom: 15 }}>
            <h3 style={{ fontSize: 11, fontWeight: 700, color: "#1a6b3c", marginBottom: 6 }}>Imposto/IVA</h3>
            <table style={{ width: "100%", maxWidth: 320, marginLeft: "auto", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle("left"), background: "#f0f0f0", color: "#333" }}>Taxa</th>
                  <th style={{ ...thStyle("right"), background: "#f0f0f0", color: "#333" }}>Incidência</th>
                  <th style={{ ...thStyle("right"), background: "#f0f0f0", color: "#333" }}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {ivaBreakdown.map(([rate, g]) => (
                  <tr key={rate}>
                    <td style={tdStyle()}>{rate}%</td>
                    <td style={tdStyle("right")}>{formatKz(g.incidencia)}</td>
                    <td style={tdStyle("right")}>{formatKz(g.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Sumário */}
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
            <div style={{ minWidth: 240 }}>
              <h3 style={{ fontSize: 11, fontWeight: 700, color: "#1a6b3c", marginBottom: 6, textAlign: "right" }}>Sumário</h3>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                <span>Total Ilíquido</span>
                <span>{formatKz(data.subtotal)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", color: "#666" }}>
                <span>Desconto</span>
                <span>{formatKz(0)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                <span>Valor Líquido</span>
                <span>{formatKz(data.subtotal)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", color: "#666" }}>
                <span>Imposto/IVA</span>
                <span>{formatKz(data.iva_total)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, marginTop: 4, borderTop: "2px solid #1a6b3c", fontSize: 14, fontWeight: 700, color: "#1a6b3c" }}>
                <span>Total</span>
                <span>{formatKz(data.total)}</span>
              </div>
            </div>
          </div>

          {/* Payment method */}
          <div style={{ marginBottom: 15, fontSize: 11 }}>
            <span>Método: {PAYMENT_METHOD_LABELS[data.payment_method] ?? data.payment_method} • Estado: </span>
            <span style={{
              display: "inline-block", padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 600,
              background: data.payment_status === "pago" ? "#d4edda" : "#fff3cd",
              color: data.payment_status === "pago" ? "#155724" : "#856404",
            }}>
              {data.payment_status.toUpperCase()}
            </span>
          </div>

          {/* Footer: QR + Hash */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 30, paddingTop: 15, borderTop: "1px solid #ddd" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {data.invoice_id ? (
                <img
                  src={`${API_URL}/invoices/${data.invoice_id}/qrcode`}
                  alt="QR Code de verificação AGT"
                  style={{ width: 80, height: 80, border: "1px solid #ddd" }}
                />
              ) : (
                <QRCodeSVG value={qrContent} size={80} level="M" />
              )}
            </div>
            <div style={{ textAlign: "right", fontSize: 9, color: "#888" }}>
              <p>Emitido por programa validado n.º FE/375/AGT/2026|Mosap Pay</p>
              <p>© 2026 Mosap 3</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export { generateFiscalHash, buildQRContent, mergeInvoiceRecord };
export type { InvoiceData, InvoiceItem, InvoiceRecord };
