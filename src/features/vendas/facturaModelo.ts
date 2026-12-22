import type { InvoiceData } from "@/components/InvoicePDF";
import type { FacturaDto } from "./api";

/**
 * Converte o documento fiscal da API para o modelo único de factura
 * (InvoicePDF): o mesmo no kiosk, no portal do fornecedor e no backoffice.
 */
export function invoiceDataFromFactura(f: FacturaDto): InvoiceData {
  return {
    sale_code: f.sale_code,
    invoice_number: f.document_no,
    invoice_id: f.id,
    document_type: f.document_type,
    created_at: f.system_entry_date || f.document_date,
    farmer_name: f.customer.name,
    farmer_code: f.farmer?.code ?? "",
    farmer_phone: f.farmer?.phone ?? null,
    patec_label: f.farmer?.patec ?? null,
    supplier_name: f.supplier.name,
    supplier_nif: f.supplier.nif,
    subtotal: Number(f.subtotal),
    iva_total: Number(f.vat_amount),
    total: Number(f.total),
    payment_method: f.payment_method ?? "unitel_money",
    // A FT de uma venda em parcelas ainda está por pagar (os recibos liquidam-na).
    payment_status:
      f.document_status === "A"
        ? "anulado"
        : f.document_type === "NC" || f.credit_note
          ? "creditado"
          : f.document_type === "FT"
            ? "a pagar"
            : "pago",
    reference: f.reference_document?.document_no
      ? { document_no: f.reference_document.document_no, reason: f.reference_document.reason }
      : null,
    receipt: f.source_document
      ? {
          source_document_no: f.source_document.document_no,
          source_document_date: f.source_document.document_date,
          amount: Number(f.source_document.amount),
        }
      : null,
    items: f.lines.map((l) => ({
      product_name: l.description,
      quantity: Number(l.quantity),
      unit_price: Number(l.unit_price_base),
      iva_rate: Number(l.tax_percentage),
      iva_amount: Number(l.tax_contribution),
      line_total: Number(l.line_gross),
    })),
  };
}
