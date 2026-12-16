import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Package } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePortal } from "@/components/fornecedor/portalContext";
import { portalSource } from "@/components/fornecedores/catalogSource";
import SupplierProductsTab, { type ProductsView } from "@/components/fornecedores/SupplierProductsTab";

const TABS: ProductsView[] = ["catalog", "stock"];

/**
 * Catálogo e stock da empresa, em dois separadores:
 * - Catálogo: o que cada produto é (nome, categoria, PATEC, unidade e
 *   limite por época), com editar e eliminar;
 * - Stock & Preço: quantidade, mínimo, preço e estado, com entradas,
 *   saídas e mudança de preço.
 * O separador fica no URL (?tab=stock), para o alerta de stock abrir direto.
 * Um vendedor só consulta. Tudo pela API do portal.
 */
export default function FornecedorCatalogo() {
  const { portal } = usePortal();
  const source = useMemo(
    () => portalSource(!!portal?.canManage, portal?.manageMessage),
    [portal?.canManage, portal?.manageMessage],
  );
  const [params, setParams] = useSearchParams();
  const tab: ProductsView = TABS.includes(params.get("tab") as ProductsView) ? (params.get("tab") as ProductsView) : "catalog";

  // Só o resumo (1 produto por página): o nº no mínimo vem da API.
  const { data: summary } = useQuery({
    queryKey: [...source.key, "products", "summary"],
    queryFn: async () => (await source.productsPage({ page: 1, per_page: 1 })).summary,
  });
  const low = summary?.low_stock ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Catálogo & Stock"
        description="Produtos da empresa, o stock e os preços. O stock altera-se com entradas, saídas e acertos, e fica tudo no histórico."
        icon={Package}
      />
      <Tabs
        value={tab}
        onValueChange={(v) => setParams((p) => { const next = new URLSearchParams(p); next.set("tab", v); return next; }, { replace: true })}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="catalog">Catálogo</TabsTrigger>
          <TabsTrigger value="stock" className="gap-1.5">
            Stock & Preço
            {low > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground" title={`${low} no stock mínimo`}>
                <AlertTriangle className="h-3 w-3" aria-hidden />{low}
              </span>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="catalog" className="mt-0"><SupplierProductsTab source={source} view="catalog" /></TabsContent>
        <TabsContent value="stock" className="mt-0"><SupplierProductsTab source={source} view="stock" /></TabsContent>
      </Tabs>
    </div>
  );
}
