import { Receipt } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { FacturasLista } from "@/features/vendas/FacturasLista";

/** Backoffice: documentos fiscais de todas as empresas, só consulta. */
const Mosap3PayFacturas = () => (
  <div className="space-y-4">
    <PageHeader
      title="Facturas"
      description="Documentos fiscais emitidos pelos fornecedores. Só consulta."
      icon={Receipt}
    />
    <FacturasLista modo="backoffice" />
  </div>
);

export default Mosap3PayFacturas;
