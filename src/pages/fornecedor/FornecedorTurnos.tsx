import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/ui/error-state";
import { Clock, Loader2, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { supplierPortalApi } from "@/integrations/api/supplierPortal";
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
  const [statusFilter, setStatusFilter] = useState<Filtro>("aberto");

  const query = useQuery({
    queryKey: ["supplier-portal", "turnos", statusFilter, page],
    placeholderData: keepPreviousData,
    // Turnos abertos mudam a cada venda: actualiza sozinho.
    refetchInterval: statusFilter === "aberto" ? 30_000 : false,
    queryFn: () => supplierPortalApi.shifts({
      status: statusFilter === "all" ? undefined : statusFilter,
      page,
      per_page: PAGE_SIZE,
    }),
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
          <div className="flex gap-2">
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as Filtro); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Estado do turno" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="aberto">Abertos</SelectItem>
                <SelectItem value="fechado">Fechados</SelectItem>
                <SelectItem value="all">Todos os turnos</SelectItem>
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
            {statusFilter === "aberto" ? "Nenhum turno aberto neste momento." : statusFilter === "all" ? "Sem turnos registados ainda." : "Nenhum turno fechado."}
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
      <p className="text-xs text-muted-foreground">
        Facturado = facturas (FR/FT) das vendas do turno menos notas de crédito. Recebido = parcelas pagas por Unitel Money dessas vendas.
      </p>
    </div>
  );
};

export default FornecedorTurnos;
