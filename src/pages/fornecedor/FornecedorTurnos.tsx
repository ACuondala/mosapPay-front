import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Clock, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { useServerTableApi } from "@/hooks/useServerTableApi";

interface Shift {
  id: string; status: string; opened_at: string; closed_at: string | null;
  opening_note: string | null; closing_note: string | null;
  totals: any; seller_id: string; pos_id: string | null;
  supplier_sellers?: { full_name: string; username: string } | null;
  supplier_pos?: { pos_code: string; label: string | null } | null;
}

const PAGE_SIZE = 20;

const fmtKz = (n: number) => new Intl.NumberFormat("pt-AO", { style: "currency", currency: "AOA", maximumFractionDigits: 0 }).format(n || 0);

const FornecedorTurnos = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { rows: list, total, isLoading: loading, isFetching } = useServerTableApi<Shift>({
    endpoint: "supplier-pos-shift",
    page,
    pageSize: PAGE_SIZE,
    params: { supplier_id: supplier?.id },
    filters: { status: statusFilter },
    sort: "opened_at:desc",
    enabled: !!supplier?.id,
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-heading flex items-center gap-2"><Clock className="h-6 w-6 text-primary" /> Turnos de Caixa</h1>
          <p className="text-sm text-muted-foreground">Histórico de turnos abertos pelos vendedores nos terminais POS.</p>
        </div>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Estado do turno" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os turnos</SelectItem>
            <SelectItem value="aberto">Aberto</SelectItem>
            <SelectItem value="fechado">Fechado</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="p-0 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />A carregar…</div>
        ) : list.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            {statusFilter === "all" ? "Sem turnos registados ainda." : "Nenhum turno com este estado."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>POS</TableHead>
                  <TableHead>Aberto</TableHead>
                  <TableHead>Fechado</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Vendas</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium">{s.supplier_sellers?.full_name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{s.supplier_sellers?.username}</div>
                    </TableCell>
                    <TableCell>{s.supplier_pos?.label || s.supplier_pos?.pos_code || "—"}</TableCell>
                    <TableCell className="text-xs">{format(new Date(s.opened_at), "dd/MM HH:mm")}</TableCell>
                    <TableCell className="text-xs">{s.closed_at ? format(new Date(s.closed_at), "dd/MM HH:mm") : "—"}</TableCell>
                    <TableCell>
                      {s.status === "aberto"
                        ? <Badge className="bg-success text-success-foreground">Aberto</Badge>
                        : <Badge variant="secondary">Fechado</Badge>}
                    </TableCell>
                    <TableCell className="text-right">{s.totals?.count ?? 0}</TableCell>
                    <TableCell className="text-right font-mono">{fmtKz(Number(s.totals?.total || 0))}</TableCell>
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
              {isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
            </p>
            <div className="flex gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};

export default FornecedorTurnos;
