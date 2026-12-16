import { FileText } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { FacturasLista } from "@/features/vendas/FacturasLista";

/** Backoffice: notas de crédito (documentos NC) de todas as empresas, só consulta. */
const Mosap3PayNotasCredito = () => (
  <div className="space-y-4">
    <PageHeader title="Notas de Crédito" description="Notas de crédito emitidas pelos fornecedores. Só consulta." icon={FileText} />
    <FacturasLista modo="backoffice" tipoInicial="NC" />
  </div>
);

export default Mosap3PayNotasCredito;
