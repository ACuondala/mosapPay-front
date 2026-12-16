import { Monitor } from "lucide-react";
import { PortalCatalogPage } from "@/components/fornecedor/PortalCatalogPage";
import SupplierPosTab from "@/components/fornecedores/SupplierPosTab";

/** Terminais POS da empresa: a conta do fornecedor cria, altera e elimina. */
export default function FornecedorPOS() {
  return (
    <PortalCatalogPage
      icon={Monitor}
      title="Terminais POS"
      description="Os terminais onde os vendedores vendem aos agricultores. Cada código é único na plataforma."
      Tab={SupplierPosTab}
    />
  );
}
