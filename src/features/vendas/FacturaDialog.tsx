import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { InvoicePDF } from "@/components/InvoicePDF";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FacturaDto } from "./api";
import { invoiceDataFromFactura } from "./facturaModelo";

const TITULOS: Record<string, string> = {
  FT: "Factura",
  FR: "Factura/Recibo",
  NC: "Nota de Crédito",
  RC: "Recibo",
  RG: "Outros Recibos",
};

/** Documento fiscal emitido pela API, no modelo único de factura (o mesmo do kiosk). */
export function FacturaDialog({
  factura,
  onClose,
  onSincronizar,
}: {
  factura: FacturaDto | null;
  onClose: () => void;
  /** Backoffice: sincronizar este documento com a AGT. */
  onSincronizar?: () => Promise<void>;
}) {
  const [aSincronizar, setASincronizar] = useState(false);
  const sincronizar = async () => {
    if (!onSincronizar) return;
    setASincronizar(true);
    try {
      await onSincronizar();
    } finally {
      setASincronizar(false);
    }
  };

  return (
    <Dialog open={factura !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        {factura && (
          <>
            <DialogHeader>
              <DialogTitle>
                {TITULOS[factura.document_type] ?? factura.document_type} {factura.document_no}
                {factura.document_status === "A" && <span className="ml-2 text-destructive">(anulado)</span>}
              </DialogTitle>
              <DialogDescription>
                Venda {factura.sale_code}
                {factura.agt_status ? ` · AGT: ${factura.agt_status}` : ""}
              </DialogDescription>
            </DialogHeader>
            {onSincronizar && factura.agt_status !== "aceite" && factura.agt_status !== "rejeitado" && (
              <Button variant="outline" size="sm" className="w-fit" onClick={sincronizar} disabled={aSincronizar}>
                {aSincronizar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Sincronizar com a AGT
              </Button>
            )}
            {factura.agt_error && <p className="text-xs text-amber-700 dark:text-amber-300">AGT: {factura.agt_error}</p>}
            {factura.source_document && (
              <p className="text-sm">
                Recibo referente a <strong>{factura.source_document.document_no}</strong>
              </p>
            )}
            {factura.reference_document?.document_no && (
              <p className="text-sm">
                Nota de crédito referente a <strong>{factura.reference_document.document_no}</strong>
                {factura.reference_document.reason ? ` · Motivo: ${factura.reference_document.reason}` : ""}
              </p>
            )}
            {factura.credit_note && (
              <p className="text-sm text-destructive">
                Creditado pela <strong>{factura.credit_note}</strong>
              </p>
            )}
            <InvoicePDF data={invoiceDataFromFactura(factura)} qrContent={factura.qr_payload ?? ""} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
