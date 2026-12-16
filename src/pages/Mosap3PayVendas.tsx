import { ShoppingCart } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { VendasLista } from "@/features/vendas/VendasLista";

/** Backoffice: vendas do POS de todas as empresas, só consulta. */
const Mosap3PayVendas = () => (
  <div className="space-y-4">
    <PageHeader
      title="Histórico de Vendas"
      description="Vendas feitas pelos fornecedores no POS, pagas em parcelas Unitel Money. Só consulta."
      icon={ShoppingCart}
    />
    <VendasLista modo="backoffice" />
  </div>
);

export default Mosap3PayVendas;
