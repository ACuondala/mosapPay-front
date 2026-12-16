import { Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatKz } from "@/lib/numberFormat";
import type { FacturaDto } from "./api";

const TITULOS: Record<string, string> = {
  FT: "Factura",
  FR: "Factura/Recibo",
  NC: "Nota de Crédito",
  RC: "Recibo",
  RG: "Outros Recibos",
};

/** Documento fiscal emitido pela API, para ver e imprimir. */
export function FacturaDialog({ factura, onClose }: { factura: FacturaDto | null; onClose: () => void }) {
  return (
    <Dialog open={factura !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg print:max-w-none print:border-0 print:shadow-none">
        {factura && (
          <div className="space-y-3 text-sm">
            <DialogHeader>
              <DialogTitle>
                {TITULOS[factura.document_type] ?? factura.document_type} {factura.document_no}
                {factura.document_status === "A" && <span className="ml-2 text-destructive">(anulado)</span>}
              </DialogTitle>
              <DialogDescription>
                {factura.supplier.name} · NIF {factura.supplier.nif} · {factura.document_date}
              </DialogDescription>
            </DialogHeader>
            <p>
              Cliente: {factura.customer.name} · NIF {factura.customer.tax_id}
              <span className="block text-xs text-muted-foreground">Venda {factura.sale_code}</span>
            </p>
            <table className="w-full text-xs tabular-nums">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="py-1">Descrição</th>
                  <th className="text-right">Qtd.</th>
                  <th className="text-right">Preço</th>
                  <th className="text-right">IVA</th>
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {factura.lines.map((l) => (
                  <tr key={l.line_number} className="border-b last:border-0">
                    <td className="py-1">{l.description}</td>
                    <td className="text-right">
                      {l.quantity} {l.unit}
                    </td>
                    <td className="text-right">{formatKz(l.unit_price_base)}</td>
                    <td className="text-right">{l.tax_percentage}%</td>
                    <td className="text-right">{formatKz(l.line_gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-end justify-between gap-4">
              {factura.qr_payload ? (
                <QRCodeSVG value={factura.qr_payload} size={80} level="M" aria-label="Código QR de consulta na AGT" />
              ) : (
                <span />
              )}
              <dl className="w-56 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd>{formatKz(factura.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>IVA</dt>
                  <dd>{formatKz(factura.vat_amount)}</dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>Total</dt>
                  <dd>{formatKz(factura.total)}</dd>
                </div>
              </dl>
            </div>
            {factura.agt_error && <p className="text-xs text-amber-700 dark:text-amber-300">AGT: {factura.agt_error}</p>}
            <DialogFooter className="print:hidden">
              <Button onClick={() => window.print()}>
                <Printer className="mr-2 h-4 w-4" /> Imprimir
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
