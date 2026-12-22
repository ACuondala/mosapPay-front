import { useRef, useState } from "react";
import { AgtQrCode } from "@/components/AgtQrCode";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Printer, Download } from "lucide-react";
import { toast } from "sonner";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";

type PrintSize = "a4" | "80mm" | "58mm";

const PRINT_SIZE_LABELS: Record<PrintSize, string> = {
  a4: "A4",
  "80mm": "Térmico 80mm",
  "58mm": "Térmico 58mm",
};

/** Formato escolhido neste equipamento: cada posto lembra a sua impressora. */
const PRINT_SIZE_KEY = "mosap3_print_size";

function storedPrintSize(): PrintSize {
  try {
    const v = localStorage.getItem(PRINT_SIZE_KEY);
    return v === "a4" || v === "80mm" || v === "58mm" ? v : "a4";
  } catch {
    return "a4";
  }
}

/**
 * Papel térmico: largura do rolo e área que a cabeça imprime (rolos de 80 mm
 * imprimem ~72 mm, os de 58 mm ~48 mm). O conteúdo fica dentro da área
 * imprimível para nenhum controlador (USB, Bluetooth, rede ou POS) o cortar.
 */
const THERMAL_PAPER = {
  80: { printable: 72, font: 11, qr: 38 },
  58: { printable: 48, font: 9, qr: 30 },
} as const;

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
  /** Recibo (RC): a factura que liquida e o valor recebido. Sem isto, é uma factura com linhas. */
  receipt?: { source_document_no: string; source_document_date: string | null; amount: number } | null;
  /** Nota de crédito (NC): documento que credita e motivo. */
  reference?: { document_no: string; reason: string | null } | null;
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
function printAfterImagesLoad(printWindow: Window, beforePrint?: (w: Window) => void): void {
  let printed = false;
  const doPrint = () => {
    if (printed) return;
    printed = true;
    beforePrint?.(printWindow);
    printWindow.focus();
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

/** Escapa texto vindo da API (nomes de produtos, empresas, produtores) antes de o pôr em HTML. */
const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const formatDate = (d: string) => new Date(d).toLocaleDateString("pt-AO");

/** Corpo do recibo (RC) no A4: o documento liquidado e o valor recebido. */
function ReceiptA4({ data, receipt }: { data: InvoiceData; receipt: NonNullable<InvoiceData["receipt"]> }) {
  return (
    <>
      <p style={{ marginBottom: 12, fontSize: 12 }}>
        Recebemos de <strong>{data.farmer_name}</strong> a quantia de <strong>{formatKz(data.total)}</strong>, por conta do
        documento abaixo.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 15 }}>
        <thead>
          <tr>
            <th style={thStyle("left")}>Documento</th>
            <th style={thStyle("left")}>Data</th>
            <th style={thStyle("right")}>Valor recebido</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={tdStyle()}>{receipt.source_document_no}</td>
            <td style={tdStyle()}>{receipt.source_document_date ? formatDate(receipt.source_document_date) : "—"}</td>
            <td style={tdStyle("right")}>{formatKz(receipt.amount)}</td>
          </tr>
        </tbody>
      </table>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20 }}>
        <div style={{ minWidth: 240 }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", color: "#666" }}>
            <span>IVA incluído</span>
            <span>{formatKz(data.iva_total)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, marginTop: 4, borderTop: "2px solid #1a6b3c", fontSize: 14, fontWeight: 700, color: "#1a6b3c" }}>
            <span>Total recebido</span>
            <span>{formatKz(data.total)}</span>
          </div>
        </div>
      </div>
    </>
  );
}

/** Linha PATEC do adquirente — igual no A4 e no talão. */
const patecText = (data: InvoiceData): string | null =>
  data.patec_label || (data.patec_number ? `PATEC ${data.patec_number}${data.patec_code ? ` — ${data.patec_code}` : ""}` : null);

/**
 * Estilos do talão térmico, todos dentro de `.tk` para não tocarem no resto da
 * aplicação. Os mesmos estilos servem a pré-visualização e a impressão, por isso
 * o que sai na impressora é o que se vê no ecrã.
 */
function thermalCss(widthMm: 80 | 58): string {
  const paper = THERMAL_PAPER[widthMm];
  const f = paper.font;
  return `
    .tk, .tk * { margin: 0; padding: 0; box-sizing: border-box; }
    .tk { width: ${paper.printable}mm; margin: 0 auto; padding: 2mm 0 6mm; background: #fff; color: #000;
      font-family: 'Courier New', monospace; font-size: ${f}px; line-height: 1.25; text-align: left; }
    .tk-center { text-align: center; }
    .tk-bold { font-weight: 700; }
    .tk-logo { height: 26px; margin: 0 auto 4px; display: block; filter: grayscale(1) contrast(1.4); }
    .tk-divider { border-top: 1px dashed #000; margin: 6px 0; }
    .tk-item { margin: 4px 0; }
    .tk-wrap { word-break: break-word; overflow-wrap: anywhere; }
    .tk-row { display: flex; justify-content: space-between; gap: 4px; padding: 1px 0; }
    .tk-row > span:last-child { text-align: right; white-space: nowrap; }
    .tk-small { font-size: ${f - 1}px; }
    .tk-tiny { font-size: ${f - 2}px; }
    .tk-title { font-weight: 700; margin: 4px 0 2px; }
    .tk-total { font-size: ${f + 2}px; font-weight: 700; }
    .tk-qr { margin: 6px auto; text-align: center; }
    .tk-qr svg { width: ${paper.qr}mm; height: ${paper.qr}mm; }
    .tk-item, .tk-row, .tk-qr { break-inside: avoid; page-break-inside: avoid; }
  `;
}

/** Talão térmico (80mm/58mm): coluna única com o mesmo conteúdo da factura A4. */
function ThermalTicket({ data, docLabel, qrContent }: { data: InvoiceData; docLabel: string; qrContent: string }) {
  const dateFormatted = new Date(data.created_at).toLocaleString("pt-AO", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const patec = patecText(data);

  return (
    <div className="tk">
      <div className="tk-center">
        <img className="tk-logo" src={mosapLogo} alt="MOSAP3" />
        <div className="tk-bold tk-wrap">{data.supplier_name || "MOSAP3Pay"}</div>
        <div>NIF: {data.supplier_nif || "—"}</div>
      </div>
      <div className="tk-divider" />
      <div className="tk-bold tk-center">{docLabel}</div>
      <div className="tk-center tk-wrap">Nº: {data.invoice_number || data.sale_code}</div>
      <div className="tk-center">{dateFormatted}</div>
      {data.reference && (
        <>
          <div className="tk-center tk-bold tk-wrap">Referente a: {data.reference.document_no}</div>
          {data.reference.reason && <div className="tk-center tk-wrap tk-small">Motivo: {data.reference.reason}</div>}
        </>
      )}
      <div className="tk-divider" />
      <div className="tk-title">Adquirente</div>
      <div className="tk-wrap">{data.farmer_name}</div>
      <div>Código: {data.farmer_code}</div>
      {data.farmer_phone && <div>Tel: {data.farmer_phone}</div>}
      {patec && <div className="tk-wrap">{patec}</div>}
      {data.patec_valid_until && <div>Válido até: {new Date(data.patec_valid_until).toLocaleDateString("pt-AO")}</div>}
      {data.parcel_size_label && <div className="tk-wrap">Parcela: {data.parcel_size_label}</div>}
      <div className="tk-divider" />
      {data.receipt ? (
        <>
          <div className="tk-title">Recebido por conta de</div>
          <div className="tk-row"><span>Documento</span><span>{data.receipt.source_document_no}</span></div>
          {data.receipt.source_document_date && (
            <div className="tk-row"><span>Data</span><span>{formatDate(data.receipt.source_document_date)}</span></div>
          )}
          <div className="tk-divider" />
          <div className="tk-row"><span>IVA incluído</span><span>{formatKz(data.iva_total)}</span></div>
          <div className="tk-row tk-total"><span>Recebido</span><span>{formatKz(data.total)}</span></div>
        </>
      ) : (
        <>
      {data.items.map((item, i) => (
        <div className="tk-item" key={i}>
          <div className="tk-wrap">{String(i + 1).padStart(5, "0")} {item.product_name}</div>
          <div className="tk-row tk-small">
            <span>{formatQty(Number(item.quantity))} x {formatKz(Number(item.unit_price))}</span>
            <span>{formatKz(Number(item.unit_price) * Number(item.quantity))}</span>
          </div>
          <div className="tk-tiny">Imposto {Math.round(Number(item.iva_rate ?? 0))}% · Desc. {formatKz(0)}</div>
        </div>
      ))}
      <div className="tk-divider" />
      <div className="tk-title">Imposto/IVA</div>
      {computeIvaBreakdown(data.items).map(([rate, g]) => (
        <div key={rate}>
          <div className="tk-row"><span>Taxa</span><span>{rate}%</span></div>
          <div className="tk-row"><span>Incidência</span><span>{formatKz(g.incidencia)}</span></div>
          <div className="tk-row"><span>Valor</span><span>{formatKz(g.valor)}</span></div>
        </div>
      ))}
      <div className="tk-divider" />
      <div className="tk-title">Sumário</div>
      <div className="tk-row"><span>Total Ilíquido</span><span>{formatKz(data.subtotal)}</span></div>
      <div className="tk-row"><span>Desconto</span><span>{formatKz(0)}</span></div>
      <div className="tk-row"><span>Valor Líquido</span><span>{formatKz(data.subtotal)}</span></div>
      <div className="tk-row"><span>Imposto/IVA</span><span>{formatKz(data.iva_total)}</span></div>
      <div className="tk-row tk-total"><span>Total</span><span>{formatKz(data.total)}</span></div>
        </>
      )}
      <div className="tk-divider" />
      <div>Método: {PAYMENT_METHOD_LABELS[data.payment_method] ?? data.payment_method}</div>
      <div>Estado: {data.payment_status.toUpperCase()}</div>
      {qrContent ? <div className="tk-qr"><AgtQrCode value={qrContent} size={260} /></div> : null}
      <div className="tk-tiny tk-center">Emitido por programa validado n.º FE/375/AGT/2026|Mosap Pay</div>
      <div className="tk-tiny tk-center">© 2026 Mosap 3</div>
    </div>
  );
}

/** Documento de impressão do talão: o papel tem a largura do rolo, sem margens. */
function thermalPrintDocument(title: string, body: string, widthMm: 80 | 58): string {
  return `<!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${esc(title)}</title>
      <style>
        html, body { margin: 0; padding: 0; width: ${widthMm}mm; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        ${thermalCss(widthMm)}
        /* Altura provisória; antes de imprimir passa a ser a do talão (sem papel em branco no fim). */
        @page { size: ${widthMm}mm 297mm; margin: 0; }
      </style>
    </head>
    <body>${body}</body>
    </html>`;
}

/**
 * Janela onde a factura é montada e impressa. Se o navegador bloquear a
 * janela nova (pop-ups), usa uma moldura escondida na própria página.
 */
function openPrintTarget(): Window | null {
  const popup = window.open("", "_blank");
  if (popup) return popup;

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const target = frame.contentWindow;
  if (!target) {
    frame.remove();
    return null;
  }
  target.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 500));
  return target;
}

/** Ajusta a página ao comprimento do talão, para o rolo não sair com papel em branco. */
function fitThermalPage(w: Window, widthMm: 80 | 58): void {
  const doc = w.document;
  const heightPx = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight);
  const heightMm = Math.ceil((heightPx * 25.4) / 96) + 4;
  const style = doc.createElement("style");
  style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
  doc.head.appendChild(style);
}

export const InvoicePDF = ({
  data,
  qrContent,
}: {
  data: InvoiceData;
  qrContent: string;
}) => {
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [printSize, setPrintSize] = useState<PrintSize>(storedPrintSize);

  const choosePrintSize = (size: PrintSize) => {
    setPrintSize(size);
    try {
      localStorage.setItem(PRINT_SIZE_KEY, size);
    } catch {
      // Sem armazenamento local: fica só nesta sessão.
    }
  };

  const printDocLabel = DOCUMENT_TYPE_TITLE_LABELS[data.document_type ?? "FT"] ?? "Factura";

  const thermalWidth: 80 | 58 | null = printSize === "80mm" ? 80 : printSize === "58mm" ? 58 : null;

  /** Imprime o conteúdo da pré-visualização actual, no papel escolhido. */
  const handlePrint = () => {
    const content = invoiceRef.current;
    if (!content) return;

    const printWindow = openPrintTarget();
    if (!printWindow) {
      toast.error("Não foi possível abrir a impressão. Permita janelas pop-up para este site.");
      return;
    }

    const title = `${printDocLabel} ${data.invoice_number || data.sale_code}`;

    if (thermalWidth) {
      const widthMm = thermalWidth;
      printWindow.document.write(thermalPrintDocument(title, content.innerHTML, widthMm));
      printWindow.document.close();
      printAfterImagesLoad(printWindow, (w) => fitThermalPage(w, widthMm));
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>${esc(title)}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          html, body { background: #fff; }
          body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .invoice { width: 100%; }
          table { width: 100%; border-collapse: collapse; }
          tr, .qr-block { break-inside: avoid; page-break-inside: avoid; }
          thead { display: table-header-group; }
          @page { size: A4 portrait; margin: 12mm; }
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
        <Select value={printSize} onValueChange={(v) => choosePrintSize(v as PrintSize)}>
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

      {/* Pré-visualização no papel escolhido — é exactamente isto que vai para a impressora */}
      {thermalWidth ? (
        <div className="rounded-lg border bg-muted/40 p-4 overflow-x-auto">
          <style>{thermalCss(thermalWidth)}</style>
          <div
            ref={invoiceRef}
            className="mx-auto bg-white shadow-sm"
            style={{ width: `${thermalWidth}mm` }}
            aria-label={`Pré-visualização em papel térmico de ${thermalWidth}mm`}
          >
            <ThermalTicket data={data} docLabel={docLabel} qrContent={qrContent} />
          </div>
        </div>
      ) : (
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

          {data.reference && (
            <div style={{ marginBottom: 15, padding: 10, border: "1px solid #f0c36d", background: "#fff8e6", borderRadius: 6, fontSize: 11 }}>
              <strong>Referente a: {data.reference.document_no}</strong>
              {data.reference.reason && <span> · Motivo: {data.reference.reason}</span>}
            </div>
          )}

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

          {data.receipt ? (
            <ReceiptA4 data={data} receipt={data.receipt} />
          ) : (
          <>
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

          </>
          )}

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
            <div className="qr-block" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {qrContent ? <AgtQrCode value={qrContent} size={96} /> : null}
            </div>
            <div style={{ textAlign: "right", fontSize: 9, color: "#888" }}>
              <p>Emitido por programa validado n.º FE/375/AGT/2026|Mosap Pay</p>
              <p>© 2026 Mosap 3</p>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};

export { generateFiscalHash, buildQRContent, mergeInvoiceRecord };
export type { InvoiceData, InvoiceItem, InvoiceRecord };
