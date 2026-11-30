import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShoppingCart, Search, Loader2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { usePatecLabel } from "@/hooks/usePatecLabel";
import { useServerTableApi } from "@/hooks/useServerTableApi";
import { useDebouncedValue } from "@/hooks/useServerTable";

const PAGE_SIZE = 20;

const FornecedorVendas = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const { labelByLegacy: patecLabel } = usePatecLabel({ activeOnly: true });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const debSearch = useDebouncedValue(search, 350);

  useEffect(() => { setPage(1); }, [debSearch, dateFrom, dateTo]);

  // Datas do <input type="date"> chegam como "AAAA-MM-DD" (sem hora) — sem
  // fixar início/fim do dia, "até" excluía o próprio dia final e o filtro
  // parecia "cortar" vendas feitas no dia escolhido.
  const dateFilters = useMemo(() => {
    const f: Record<string, string> = {};
    if (dateFrom) f.created_at_gte = new Date(dateFrom + "T00:00:00").toISOString();
    if (dateTo) f.created_at_lte = new Date(dateTo + "T23:59:59").toISOString();
    return f;
  }, [dateFrom, dateTo]);

  const { rows: sales, total, isLoading: loading, isFetching, isError, error, refetch } = useServerTableApi<any>({
    endpoint: "pos-sale",
    page,
    pageSize: PAGE_SIZE,
    params: { supplier_id: supplier.id },
    filters: dateFilters,
    search: debSearch,
    searchColumns: ["sale_code", "farmer_name", "seller_name"],
    sort: "created_at:desc",
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-heading font-bold flex items-center gap-2"><ShoppingCart className="h-5 w-5 text-primary" /> Histórico de Vendas</h1>

      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Pesquisar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="vendas-from" className="text-xs text-muted-foreground">De</Label>
          <Input id="vendas-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-40" max={dateTo || undefined} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="vendas-to" className="text-xs text-muted-foreground">Até</Label>
          <Input id="vendas-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-40" min={dateFrom || undefined} />
        </div>
        {(dateFrom || dateTo) && (
          <Button variant="ghost" size="sm" className="gap-1 text-muted-foreground" onClick={() => { setDateFrom(""); setDateTo(""); }}>
            <X className="h-3.5 w-3.5" /> Limpar datas
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4"><LoadingState rows={6} /></div>
          ) : isError ? (
            <div className="p-4"><ErrorState onRetry={() => refetch()} description={(error as Error)?.message} /></div>
          ) : sales.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={ShoppingCart}
                title={search ? "Nenhuma venda corresponde à pesquisa" : (dateFrom || dateTo) ? "Nenhuma venda neste período" : "Nenhuma venda registada"}
                description={search ? "Tente outros termos de pesquisa." : (dateFrom || dateTo) ? "Experimente alargar o intervalo de datas." : "As vendas processadas no POS aparecerão aqui."}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Produtor</TableHead>
                    <TableHead>Vendedor</TableHead>
                    <TableHead>PATEC</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-mono text-sm">{s.sale_code}</TableCell>
                      <TableCell>{s.farmer_name}</TableCell>
                      <TableCell className="text-sm">{s.seller_name || <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>{s.patec_number ? patecLabel(s.patec_number) : "—"}</TableCell>
                      <TableCell className="text-right font-medium">{Number(s.total).toLocaleString("pt-AO")} Kz</TableCell>
                      <TableCell><Badge variant={s.payment_status === "pago" ? "default" : "outline"}>{s.payment_status}</Badge></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{new Date(s.created_at).toLocaleDateString("pt-AO")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <p className="text-xs text-muted-foreground">
                {total.toLocaleString("pt-AO")} vendas • Página {page}/{totalPages}
                {isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
              </p>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default FornecedorVendas;
