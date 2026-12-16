import { Store } from "lucide-react";
import { PortalCatalogPage } from "@/components/fornecedor/PortalCatalogPage";
import SupplierStoresTab from "@/components/fornecedores/SupplierStoresTab";

/** Lojas da empresa: a conta do fornecedor cria, altera e elimina. */
export default function FornecedorLojas() {
  return (
    <PortalCatalogPage
      icon={Store}
      title="Lojas"
      description="Os locais onde vende. Os terminais POS e os vendedores ficam associados a uma loja."
      Tab={SupplierStoresTab}
    />
  );
}
