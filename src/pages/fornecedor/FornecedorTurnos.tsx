import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/ui/error-state";
import { Clock, Loader2, ChevronLeft, ChevronRight, RefreshCw, LogOut } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getErrorMessage } from "@/integrations/api/client";
import { format } from "date-fns";
import { supplierPortalApi, type PortalShift } from "@/integrations/api/supplierPortal";
import PageHeader from "@/components/PageHeader";

const PAGE_SIZE = 20;

const fmtKz = (n: number) =>
  new Intl.NumberFormat("pt-AO", { style: "currency", currency: "AOA", maximumFractionDigits: 2 }).format(n || 0);

const fmtDate = (iso: string | null) => (iso ? format(new Date(iso), "dd/MM HH:mm") : "—");

type Filtro = "aberto" | "fechado" | "all";

/**
 * Turnos de caixa dos vendedores. Por defeito mostra os abertos, com o que
 * foi vendido, facturado e recebido em cada um (calculado na API).
 */
const FornecedorTurnos = () => {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<Filtro>("all");
  const [storeFilter, setStoreFilter] = useState<string>("all");
  const [sellerFilter, setSellerFilter] = useState<string>("all");

  // Lojas e vendedores para os filtros (histórico de turnos de uma loja).
  const storesQuery = useQuery({ queryKey: ["supplier-portal", "stores"], queryFn: supplierPortalApi.stores, staleTime: 60_000 });
  const sellersQuery = useQuery({ queryKey: ["supplier-portal", "sellers"], queryFn: supplierPortalApi.sellers, staleTime: 60_000 });
  const stores = storesQuery.data ?? [];
  const sellers = (sellersQuery.data ?? []).filter((v) => storeFilter === "all" || v.store?.id === storeFilter);

  const query = useQuery({
    queryKey: ["supplier-portal", "turnos", statusFilter, storeFilter, sellerFilter, page],
    placeholderData: keepPreviousData,
    // Turnos abertos mudam a cada venda: actualiza sozinho.
    refetchInterval: statusFilter === "fechado" ? false : 30_000,
    queryFn: () => supplierPortalApi.shifts({
      status: statusFilter === "all" ? undefined : statusFilter,
      store_id: storeFilter === "all" ? undefined : storeFilter,
      seller_id: sellerFilter === "all" ? undefined : sellerFilter,
      page,
      per_page: PAGE_SIZE,
    }),
  });

  const queryClient = useQueryClient();
  const [toClose, setToClose] = useState<PortalShift | null>(null);
  const [nota, setNota] = useState("");
  const closeShift = useMutation({
    mutationFn: (s: PortalShift) => supplierPortalApi.closeSellerShift(s.id, nota.trim() || null),
    onSuccess: () => {
      toast.success("Turno fechado.");
      setToClose(null);
      setNota("");
      void queryClient.invalidateQueries({ queryKey: ["supplier-portal", "turnos"] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const list = query.data?.data ?? [];
  const total = query.data?.meta.total ?? 0;
  const totalPages = query.data?.meta.last_page ?? 1;
  const summary = query.data?.summary;

  const kpis = [
    { label: "Turnos abertos", value: summary ? String(summary.abertos) : "—" },
    { label: "Facturado (abertos)", value: summary ? fmtKz(summary.facturado) : "—" },
    { label: "Recebido (abertos)", value: summary ? fmtKz(summary.recebido) : "—" },
    { label: "Vendas (abertos)", value: summary ? `${summary.vendas} · ${fmtKz(summary.total_vendas)}` : "—" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Turnos de Caixa"
        description="Turnos dos vendedores nos terminais POS e o que foi facturado em cada um."
        icon={Clock}
        actions={
          <div className="flex flex-wrap gap-2">
            <Select
              value={storeFilter}
              onValueChange={(v) => {
                setStoreFilter(v);
                setSellerFilter("all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full sm:w-48" aria-label="Loja"><SelectValue placeholder="Loja" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as lojas</SelectItem>
                {stores.map((st) => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sellerFilter} onValueChange={(v) => { setSellerFilter(v); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Vendedor"><SelectValue placeholder="Vendedor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os vendedores</SelectItem>
                {sellers.map((v) => <SelectItem key={v.user_id} value={v.user_id}>{v.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as Filtro); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Estado do turno" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os turnos</SelectItem>
                <SelectItem value="aberto">Abertos</SelectItem>
                <SelectItem value="fechado">Fechados</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={() => query.refetch()} disabled={query.isFetching} aria-label="Actualizar">
              <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">{k.label}</p>
            <p className="text-lg font-semibold mt-1 tabular-nums">{k.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-0 overflow-hidden">
        {query.isError ? (
          <ErrorState onRetry={() => query.refetch()} />
        ) : query.isLoading ? (
          <div className="p-8 text-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />A carregar…</div>
        ) : list.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            {storeFilter !== "all" || sellerFilter !== "all"
              ? "Nenhum turno para os filtros escolhidos."
              : statusFilter === "aberto" ? "Nenhum turno aberto neste momento." : statusFilter === "all" ? "Sem turnos registados ainda." : "Nenhum turno fechado."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>POS / Loja</TableHead>
                  <TableHead>Aberto</TableHead>
                  <TableHead>Fechado</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Vendas</TableHead>
                  <TableHead className="text-right">Facturado</TableHead>
                  <TableHead className="text-right">Recebido</TableHead>
                  <TableHead className="w-px" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.vendedor.nome || "—"}</TableCell>
                    <TableCell>
                      <div>{s.pos?.nome || s.pos?.codigo || "—"}</div>
                      {s.loja && <div className="text-xs text-muted-foreground">{s.loja}</div>}
                    </TableCell>
                    <TableCell className="text-xs">{fmtDate(s.aberto_em)}</TableCell>
                    <TableCell className="text-xs">{fmtDate(s.fechado_em)}</TableCell>
                    <TableCell>
                      {s.estado === "aberto"
                        ? <Badge className="bg-success text-success-foreground">Aberto</Badge>
                        : <Badge variant="secondary">Fechado</Badge>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div>{s.totais.vendas}</div>
                      <div className="text-xs text-muted-foreground">{fmtKz(s.totais.total_vendas)}</div>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      <div className="font-semibold">{fmtKz(s.totais.facturado)}</div>
                      <div className="text-xs text-muted-foreground">{s.totais.documentos} doc.</div>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{fmtKz(s.totais.recebido)}</TableCell>
                    <TableCell>
                      {s.estado === "aberto" && (
                        <Button variant="outline" size="sm" onClick={() => setToClose(s)}>
                          <LogOut className="h-3.5 w-3.5 mr-1.5" /> Fechar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <p className="text-xs text-muted-foreground">
              {total.toLocaleString("pt-AO")} turnos • Página {page}/{totalPages}
              {query.isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
            </p>
            <div className="flex gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Página anterior"><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Página seguinte"><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </Card>
      <AlertDialog open={!!toClose} onOpenChange={(open) => { if (!open && !closeShift.isPending) { setToClose(null); setNota(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fechar o turno de {toClose?.vendedor.nome || "vendedor"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Turno aberto em {fmtDate(toClose?.aberto_em ?? null)}{toClose?.pos ? ` no ${toClose.pos.nome || toClose.pos.codigo}` : ""}.
              Use quando o vendedor se esqueceu de o fechar. As vendas do turno ficam como estão; o vendedor terá de abrir um turno novo para vender.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            placeholder="Nota (opcional)"
            value={nota}
            maxLength={500}
            onChange={(e) => setNota(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closeShift.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={closeShift.isPending}
              onClick={(e) => { e.preventDefault(); if (toClose) closeShift.mutate(toClose); }}
            >
              {closeShift.isPending ? "A fechar…" : "Fechar turno"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p className="text-xs text-muted-foreground">
        Turnos esquecidos fecham sozinhos 5 minutos depois do fim da escala do vendedor, se não houver vendas em curso; também os pode fechar aqui.
      </p>
      <p className="text-xs text-muted-foreground">
        Facturado = facturas (FR/FT) das vendas do turno menos notas de crédito. Recebido = parcelas pagas por Unitel Money dessas vendas.
      </p>
    </div>
  );
};

export default FornecedorTurnos;
