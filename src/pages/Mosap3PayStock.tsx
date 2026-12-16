import { useSearchParams } from "react-router-dom";
import { BarChart3, Boxes, History, Warehouse } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PageHeader from "@/components/PageHeader";
import StockProductsTab from "@/components/stock/StockProductsTab";
import StockMovementsTab from "@/components/stock/StockMovementsTab";
import StockAnalysisTab from "@/components/stock/StockAnalysisTab";

const TABS = ["produtos", "movimentos", "analise"] as const;
type Tab = (typeof TABS)[number];

/**
 * Stock do MOSAP3Pay (só consulta, só empresas aprovadas): produtos,
 * movimentos e análise. As entradas, saídas e acertos são do fornecedor, no
 * portal; os dados, filtros e totais vêm da API (/api/v1/stock).
 */
const Mosap3PayStock = () => {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "produtos";

  const setTab = (next: string) => {
    const p = new URLSearchParams(params);
    if (next === "produtos") p.delete("tab");
    else p.set("tab", next);
    setParams(p, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock"
        description="Stock das empresas aprovadas. As entradas, saídas e acertos são registados pelos fornecedores, no portal."
        icon={Warehouse}
      />

      <Tabs value={tab} onValueChange={setTab} className="space-y-5">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="produtos" className="gap-1.5"><Boxes className="h-4 w-4" />Produtos</TabsTrigger>
          <TabsTrigger value="movimentos" className="gap-1.5"><History className="h-4 w-4" />Movimentos</TabsTrigger>
          <TabsTrigger value="analise" className="gap-1.5"><BarChart3 className="h-4 w-4" />Análise</TabsTrigger>
        </TabsList>
        <TabsContent value="produtos" className="mt-0"><StockProductsTab /></TabsContent>
        <TabsContent value="movimentos" className="mt-0"><StockMovementsTab /></TabsContent>
        <TabsContent value="analise" className="mt-0"><StockAnalysisTab /></TabsContent>
      </Tabs>
    </div>
  );
};

export default Mosap3PayStock;
