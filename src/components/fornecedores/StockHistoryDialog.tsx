import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import ListPager from "@/components/ListPager";
import { getErrorMessage, type PaginatedResponse } from "@/integrations/api/client";
import type { ApiStockMovement, MovementType } from "@/integrations/api/stock";
import { formatQty } from "./keys";

const TYPE_STYLES: Record<MovementType, string> = {
  entrada: "border-success/30 bg-success/10 text-success",
  saida: "border-destructive/30 bg-destructive/10 text-destructive",
  ajuste: "border-warning/30 bg-warning/10 text-warning",
  venda: "border-primary/30 bg-primary/10 text-primary",
};

export interface StockHistoryProduct {
  id: string;
  name: string;
  unit: string;
  /** Para o subtítulo, ex.: o nome da empresa no backoffice. */
  subtitle?: string;
}

/** Histórico de movimentos de um produto, paginado pela API. */
export default function StockHistoryDialog({ product, queryKey, fetchPage, onClose }: {
  product: StockHistoryProduct | null;
  queryKey: readonly unknown[];
  fetchPage: (productId: string, page: number) => Promise<PaginatedResponse<ApiStockMovement>>;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [product?.id]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [...queryKey, "stock-movements", product?.id, page],
    queryFn: () => fetchPage(product!.id, page),
    enabled: !!product,
    placeholderData: (prev) => prev,
  });

  const movements = data?.data ?? [];

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><History className="h-5 w-5 text-primary" />Histórico de stock</DialogTitle>
          <DialogDescription>{product?.name}{product?.subtitle ? ` · ${product.subtitle}` : ""}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <Skeleton className="h-40 w-full rounded-xl" />
        ) : isError ? (
          <ErrorState title="Não foi possível carregar o histórico" description={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : movements.length === 0 ? (
          <EmptyState icon={History} title="Sem movimentos" description="Este produto ainda não teve entradas, saídas, acertos nem vendas." size="sm" />
        ) : (
          <div className="overflow-hidden rounded-xl border">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead className="hidden md:table-cell">Utilizador</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-sm">{format(new Date(m.created_at), "dd/MM/yyyy HH:mm", { locale: pt })}</TableCell>
                      <TableCell><Badge variant="outline" className={TYPE_STYLES[m.type]}>{m.type_label}</Badge></TableCell>
                      <TableCell className={`text-right tabular-nums font-medium ${m.quantity < 0 ? "text-destructive" : "text-success"}`}>
                        {m.quantity > 0 ? "+" : ""}{formatQty(m.quantity)} {product?.unit}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground">
                        {formatQty(m.stock_before)} → <span className="font-medium text-foreground">{formatQty(m.stock_after)}</span>
                      </TableCell>
                      <TableCell className="max-w-[16rem] text-sm">{m.reason ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="hidden text-sm md:table-cell">{m.user?.name ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ListPager meta={data?.meta} onPageChange={setPage} loading={isFetching} className="md:px-4" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
