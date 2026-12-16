import { FileText } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { FacturasLista } from "@/features/vendas/FacturasLista";

const FornecedorFacturas = () => (
  <div className="space-y-4">
    <PageHeader
      title="Facturas"
      description="Documentos fiscais emitidos pela sua empresa. As vendas do POS emitem uma Factura/Recibo quando ficam pagas."
      icon={FileText}
    />
    <FacturasLista modo="portal" />
  </div>
);

export default FornecedorFacturas;
