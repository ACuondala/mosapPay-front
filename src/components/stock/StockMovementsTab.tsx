import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, Search, ShoppingCart, X, type LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import ListPager from "@/components/ListPager";
import { formatQty } from "@/components/fornecedores/keys";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { getErrorMessage } from "@/integrations/api/client";
import { suppliersApi } from "@/integrations/api/suppliers";
import { MOVEMENT_LABELS, MOVEMENT_TYPES, stockApi, type MovementType } from "@/integrations/api/stock";
import { ALL, STOCK_KEY, orUndefined, useApprovedSuppliers } from "./options";

const MOVEMENT_ICONS: Record<MovementType, LucideIcon> = {
  entrada: ArrowDownToLine,
  saida: ArrowUpFromLine,
  ajuste: ClipboardCheck,
  venda: ShoppingCart,
};

const TYPE_STYLES: Record<MovementType, string> = {
  entrada: "border-success/30 bg-success/10 text-success",
  saida: "border-destructive/30 bg-destructive/10 text-destructive",
  ajuste: "border-warning/30 bg-warning/10 text-warning",
  venda: "border-primary/30 bg-primary/10 text-primary",
};

/**
 * Movimentos de stock de todas as empresas aprovadas (só consulta). Filtros
 * por empresa, produto, tipo e datas; a API filtra, pagina e soma por tipo.
 */
export default function StockMovementsTab() {
  const [supplierId, setSupplierId] = useState(ALL);
  const [productId, setProductId] = useState(ALL);
  const [type, setType] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const debSearch = useDebouncedValue(search.trim(), 350);

  useEffect(() => { setPage(1); }, [supplierId, productId, type, debSearch, dateFrom, dateTo]);
  // O produto pertence à empresa: trocar de empresa limpa-o.
  useEffect(() => { setProductId(ALL); }, [supplierId]);

  const { data: suppliers = [] } = useApprovedSuppliers();
  const { data: products = [] } = useQuery({
    queryKey: ["suppliers", supplierId, "products"],
    queryFn: () => suppliersApi.products(supplierId),
    enabled: supplierId !== ALL,
    staleTime: 60_000,
  });

  const filters = {
    supplier_id: orUndefined(supplierId),
    product_id: orUndefined(productId),
    type: orUndefined(type) as MovementType | undefined,
    search: productId === ALL ? debSearch || undefined : undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    page,
  };

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [...STOCK_KEY, "ledger", filters],
    queryFn: () => stockApi.ledger(filters),
    placeholderData: (prev) => prev,
  });

  const movements = data?.data ?? [];
  const byType = data?.meta.by_type ?? [];
  const filtered = supplierId !== ALL || type !== ALL || !!debSearch || !!dateFrom || !!dateTo;
  const clear = () => {
    setSupplierId(ALL);
    setType(ALL);
    setSearch("");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <div className="space-y-5">
      {/* Os totais por tipo também filtram: clicar num tipo mostra só esse. */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {MOVEMENT_TYPES.map((t) => {
          const Icon = MOVEMENT_ICONS[t];
          const total = byType.find((b) => b.type === t)?.count;
          const active = type === t;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={active}
              onClick={() => setType(active ? ALL : t)}
              className={`flex items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 ${active ? "border-primary ring-1 ring-primary" : ""}`}
            >
              <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border ${TYPE_STYLES[t]}`}><Icon className="h-5 w-5" /></span>
              <span>
                <span className="block text-2xl font-bold tabular-nums">{total ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{MOVEMENT_LABELS[t]}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-col gap-2 border-b p-4 lg:flex-row lg:flex-wrap lg:items-center">
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger className="lg:w-56" aria-label="Empresa"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as empresas</SelectItem>
                {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {supplierId === ALL ? (
              <div className="relative lg:w-56">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Procurar produto" className="pl-8" aria-label="Procurar produto" />
              </div>
            ) : (
              <Select value={productId} onValueChange={setProductId}>
                <SelectTrigger className="lg:w-56" aria-label="Produto"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todos os produtos</SelectItem>
                  {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="lg:w-48" aria-label="Tipo de movimento"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os tipos</SelectItem>
                {MOVEMENT_TYPES.map((t) => <SelectItem key={t} value={t}>{MOVEMENT_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="lg:w-40" aria-label="Desde" />
              <span className="text-sm text-muted-foreground">a</span>
              <Input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="lg:w-40" aria-label="Até" />
            </div>
            {filtered && <Button variant="ghost" size="sm" onClick={clear}><X className="mr-1 h-4 w-4" />Limpar</Button>}
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : isError ? (
            <ErrorState className="m-4" title="Não foi possível carregar os movimentos" description={getErrorMessage(error)} onRetry={() => refetch()} />
          ) : movements.length === 0 ? (
            <EmptyState
              icon={History}
              title={filtered || productId !== ALL ? "Nenhum movimento encontrado" : "Sem movimentos"}
              description={filtered || productId !== ALL ? "Ajuste os filtros da pesquisa." : "As entradas, saídas, acertos e vendas das empresas aprovadas aparecem aqui."}
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Stock</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead className="hidden lg:table-cell">Utilizador</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-sm">{format(new Date(m.created_at), "dd/MM/yyyy HH:mm", { locale: pt })}</TableCell>
                      <TableCell className="font-medium">{m.product?.name ?? "—"}</TableCell>
                      <TableCell className="text-sm">{m.supplier?.name ?? "—"}</TableCell>
                      <TableCell><Badge variant="outline" className={TYPE_STYLES[m.type]}>{m.type_label}</Badge></TableCell>
                      <TableCell className={`whitespace-nowrap text-right font-medium tabular-nums ${m.quantity < 0 ? "text-destructive" : "text-success"}`}>
                        {m.quantity > 0 ? "+" : ""}{formatQty(m.quantity)} {m.product?.unit}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground md:table-cell">
                        {formatQty(m.stock_before)} → <span className="font-medium text-foreground">{formatQty(m.stock_after)}</span>
                      </TableCell>
                      <TableCell className="max-w-[16rem] text-sm">{m.reason ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">{m.user?.name ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {movements.length > 0 && <ListPager meta={data?.meta} onPageChange={setPage} loading={isFetching && !isLoading} />}
        </CardContent>
      </Card>
    </div>
  );
}
