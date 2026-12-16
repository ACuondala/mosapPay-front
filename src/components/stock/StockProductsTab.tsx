import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Boxes, History, PackageX, Search, Store, Warehouse, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import StatCard from "@/components/StatCard";
import ListPager from "@/components/ListPager";
import StockHistoryDialog, { type StockHistoryProduct } from "@/components/fornecedores/StockHistoryDialog";
import { formatQty } from "@/components/fornecedores/keys";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { getErrorMessage } from "@/integrations/api/client";
import { ALL, STOCK_KEY, orUndefined, useApprovedSuppliers, useProductCategories } from "./options";
import {
  stockApi, STOCK_STATUSES, STOCK_STATUS_LABELS, type ApiStockItem, type StockStatus,
} from "@/integrations/api/stock";
import { formatKz } from "@/lib/numberFormat";


const STATUS_STYLES: Record<StockStatus, string> = {
  sem_stock: "border-destructive/30 bg-destructive/10 text-destructive",
  baixo: "border-warning/30 bg-warning/10 text-warning",
  normal: "border-success/30 bg-success/10 text-success",
};

/**
 * Produtos em stock (só consulta). A API lista apenas os produtos das
 * empresas aprovadas, calcula o estado do stock e os totais; as entradas,
 * saídas e acertos são do fornecedor, no portal. Aqui só se vê o histórico.
 */
export default function StockProductsTab() {
  const [search, setSearch] = useState("");
  const [supplierId, setSupplierId] = useState(ALL);
  const [categoryId, setCategoryId] = useState(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<StockHistoryProduct | null>(null);
  const debSearch = useDebouncedValue(search.trim(), 350);

  useEffect(() => { setPage(1); }, [debSearch, supplierId, categoryId, status]);

  const filters = {
    search: debSearch || undefined,
    supplier_id: orUndefined(supplierId),
    product_category_id: orUndefined(categoryId),
    stock_status: status === ALL ? undefined : (status as StockStatus),
    page,
  };

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [...STOCK_KEY, filters],
    queryFn: () => stockApi.list(filters),
    placeholderData: (prev) => prev,
  });
  const { data: suppliers = [] } = useApprovedSuppliers();
  const { data: categories = [] } = useProductCategories();

  const summary = data?.meta.summary;
  const items = data?.data ?? [];
  const filtered = !!(debSearch || supplierId !== ALL || categoryId !== ALL || status !== ALL);

  const clear = () => {
    setSearch("");
    setSupplierId(ALL);
    setCategoryId(ALL);
    setStatus(ALL);
  };

  const openHistory = (item: ApiStockItem) => setHistory({ id: item.id, name: item.name, unit: item.unit, subtitle: item.supplier.name });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <StatCard title="Produtos" value={summary ? String(summary.products) : "—"} icon={Boxes} />
        <StatCard title="Sem stock" value={summary ? String(summary.out_of_stock) : "—"} changeType="negative" icon={PackageX} />
        <StatCard title="Stock baixo" value={summary ? String(summary.low_stock) : "—"} icon={AlertTriangle} />
        <StatCard title="Empresas" value={summary ? String(summary.suppliers) : "—"} change="aprovadas, com produtos" icon={Store} />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
            <div className="relative md:min-w-[14rem] md:flex-1">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Procurar produto" className="pl-8" aria-label="Procurar produto" />
            </div>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger className="md:w-56" aria-label="Empresa"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as empresas</SelectItem>
                {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="md:w-48" aria-label="Categoria"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as categorias</SelectItem>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="md:w-40" aria-label="Estado do stock"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todo o stock</SelectItem>
                {STOCK_STATUSES.map((s) => <SelectItem key={s} value={s}>{STOCK_STATUS_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={clear}><X className="mr-1 h-4 w-4" />Limpar</Button>
            )}
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : isError ? (
            <ErrorState className="m-4" title="Não foi possível carregar o stock" description={getErrorMessage(error)} onRetry={() => refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Warehouse}
              title={filtered ? "Nenhum produto encontrado" : "Sem produtos em stock"}
              description={filtered ? "Ajuste os filtros da pesquisa." : "Os produtos aparecem aqui quando as empresas aprovadas os registam no portal."}
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead>Empresa</TableHead>
                    <TableHead className="hidden lg:table-cell">Categoria</TableHead>
                    <TableHead className="text-right">Preço</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Mínimo</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="w-16 text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-medium">{item.name}</div>
                        <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                          <span>{item.unit}</span>
                          {item.patec_code && <Badge variant="outline" className="h-4 px-1 text-[10px] font-normal">{item.patec_code}</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{item.supplier.name}</div>
                        {item.supplier.province && <div className="text-xs text-muted-foreground">{item.supplier.province}</div>}
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">{item.category?.name ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatKz(item.price)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatQty(item.stock)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">{formatQty(item.min_stock)}</TableCell>
                      <TableCell><Badge variant="outline" className={STATUS_STYLES[item.stock_status]}>{STOCK_STATUS_LABELS[item.stock_status]}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Histórico" aria-label={`Histórico de ${item.name}`} onClick={() => openHistory(item)}>
                          <History className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {items.length > 0 && <ListPager meta={data?.meta} onPageChange={setPage} loading={isFetching && !isLoading} />}
        </CardContent>
      </Card>

      <StockHistoryDialog product={history} queryKey={STOCK_KEY} fetchPage={stockApi.movements} onClose={() => setHistory(null)} />
    </div>
  );
}
