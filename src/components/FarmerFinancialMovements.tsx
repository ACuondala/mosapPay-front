import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Loader2, Scale } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import ListPager from "@/components/ListPager";
import { farmerProfileApi } from "@/integrations/api/farmerProfile";

const PAGE_SIZE = 10;

/**
 * Movimentos financeiros do agricultor, paginados pela API
 * (GET /farmers/{id}/movements, em cache Redis no servidor).
 */
export default function FarmerFinancialMovements({ farmerId }: { farmerId: string }) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [farmerId]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["farmer_finance", farmerId, "movements", page],
    queryFn: () => farmerProfileApi.movements(farmerId, { page, per_page: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });
  const rows = data?.data ?? [];

  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-3">
        <div>
          <h3 className="font-heading font-semibold text-lg">Movimentos Financeiros</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Histórico cronológico de incentivos, compras POS e transações manuais</p>
        </div>
      </div>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Data</th>
              <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Tipo</th>
              <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Descrição</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Valor</th>
              <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Estado</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="px-6 py-8 text-center"><Loader2 className="h-4 w-4 animate-spin inline text-muted-foreground" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">Nenhum movimento registado</td></tr>
            ) : rows.map((item) => (
              <tr key={item.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                <td className="px-6 py-3 text-xs text-muted-foreground">{item.date || "—"}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={`text-[10px] ${
                    item.type === "incentivo" ? "border-primary/30 text-primary" :
                    item.type === "compra" ? "border-destructive/30 text-destructive" :
                    "border-muted-foreground/30 text-muted-foreground"
                  }`}>
                    {item.type === "incentivo" ? "↓ Incentivo" : item.type === "compra" ? "↑ Compra POS" : "≡ Manual"}
                  </Badge>
                </td>
                <td className="px-4 py-3 font-medium max-w-[300px] truncate">{item.description}</td>
                <td className={`px-4 py-3 text-right font-semibold ${
                  item.type === "incentivo" ? "text-primary" :
                  item.type === "compra" ? "text-destructive" : "text-foreground"
                }`}>
                  {item.type === "incentivo" ? "+" : "−"}{item.value.toLocaleString("pt-AO")} Kz
                </td>
                <td className="px-4 py-3">
                  <span className={`text-[10px] ${
                    item.status === "Aprovado" || item.status === "pago" ? "badge-active" :
                    item.status === "Pendente" || item.status === "pendente" ? "badge-pending" : "badge-suspended"
                  }`}>{item.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Mobile */}
      <div className="md:hidden divide-y divide-border">
        {isLoading ? (
          <div className="px-4 py-8 text-center"><Loader2 className="h-4 w-4 animate-spin inline text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-muted-foreground text-sm">Nenhum movimento registado</div>
        ) : rows.map((item) => (
          <div key={item.id} className="p-4 space-y-1">
            <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
                {item.type === "incentivo" ? (
                  <ArrowDownRight className="h-4 w-4 text-primary" />
                ) : item.type === "compra" ? (
                  <ArrowUpRight className="h-4 w-4 text-destructive" />
                ) : (
                  <Scale className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="font-medium text-sm truncate max-w-[200px]">{item.description}</span>
              </div>
              <span className={`font-semibold text-sm ${
                item.type === "incentivo" ? "text-primary" :
                item.type === "compra" ? "text-destructive" : "text-foreground"
              }`}>
                {item.type === "incentivo" ? "+" : "−"}{item.value.toLocaleString("pt-AO")} Kz
              </span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{item.date || "—"}</span>
              <span className={`text-[10px] ${
                item.status === "Aprovado" || item.status === "pago" ? "badge-active" : "badge-pending"
              }`}>{item.status}</span>
            </div>
          </div>
        ))}
      </div>
      <ListPager meta={data?.meta} onPageChange={setPage} loading={isFetching && !isLoading} />
    </Card>
  );
}
