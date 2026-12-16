import { ShoppingCart } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { VendasLista } from "@/features/vendas/VendasLista";

const FornecedorVendas = () => (
  <div className="space-y-4">
    <PageHeader title="Histórico de Vendas" description="Vendas feitas no POS, pagas em parcelas Unitel Money." icon={ShoppingCart} />
    <VendasLista modo="portal" />
  </div>
);

export default FornecedorVendas;
