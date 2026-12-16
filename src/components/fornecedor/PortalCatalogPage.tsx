import { useMemo, type ComponentType, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { usePortal } from "./portalContext";
import { portalSource, type CatalogSource } from "@/components/fornecedores/catalogSource";
import PageHeader from "@/components/PageHeader";

/**
 * Página do portal com um dos separadores partilhados com o backoffice
 * (lojas, POS, vendedores). No portal, a conta do fornecedor escreve; um
 * vendedor, ou uma empresa sem aprovação, só vê.
 */
export function PortalCatalogPage({ icon: Icon, title, description, Tab }: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  Tab: ComponentType<{ source: CatalogSource }>;
}) {
  const { portal } = usePortal();
  const source = useMemo(
    () => portalSource(!!portal?.canManage, portal?.manageMessage),
    [portal?.canManage, portal?.manageMessage],
  );

  return (
    <div className="space-y-5">
      <PageHeader title={title} description={description} icon={Icon} />
      <Tab source={source} />
    </div>
  );
}
