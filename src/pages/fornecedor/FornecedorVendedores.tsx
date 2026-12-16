import { UserCog } from "lucide-react";
import { PortalCatalogPage } from "@/components/fornecedor/PortalCatalogPage";
import SupplierSellersTab from "@/components/fornecedores/SupplierSellersTab";

/**
 * Vendedores da empresa: a conta do fornecedor cria-os (recebem o acesso por
 * e-mail), muda a loja e o PIN, e ativa ou desativa.
 */
export default function FornecedorVendedores() {
  return (
    <PortalCatalogPage
      icon={UserCog}
      title="Vendedores"
      description="Quem vende nos seus terminais POS. Cada vendedor entra com o seu e-mail e vende com o seu PIN."
      Tab={SupplierSellersTab}
    />
  );
}
