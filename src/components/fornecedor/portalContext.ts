import { useOutletContext } from "react-router-dom";
import type { PortalMe } from "@/integrations/api/supplierPortal";
import type { ApiSupplier } from "@/integrations/api/suppliers";

/** O que as páginas do portal recebem do FornecedorLayout. */
export interface PortalOutletContext {
  supplier: ApiSupplier | null;
  isSeller: boolean;
  portal: PortalMe | null;
}

export const usePortal = () => useOutletContext<PortalOutletContext>();
