import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  FileText,
  Search,
  Eye,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { api } from "@/integrations/api/client";
import { ErrorState } from "@/components/ui/error-state";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { useServerTableApi } from "@/hooks/useServerTableApi";

const PAGE_SIZE = 15;

// Nota de Crédito real (série AGT) — a tabela invoices, document_type "NC",
// não a antiga tabela local credit_notes (sem ligação nenhuma à AGT).
interface CreditNote {
  id: string;
  document_no: string;
  buyer_name: string;
  buyer_nif: string | null;
  reference_invoice_id: string | null;
  subtotal: number;
  vat_amount: number;
  total: number;
  status: string;
  agt_status: string | null;
  created_at: string;
  lines?: { reference_reason?: string | null }[];
}

const Mosap3PayNotasCredito = () => {
  const [search, setSearch] = useState("");
  const [filterSupplier, setFilterSupplier] = useState("all");
  const [detailNote, setDetailNote] = useState<CreditNote | null>(null);
  const [page, setPage] = useState(1);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>(
    [],
  );

  useEffect(() => {
    api
      .get<{ data: { id: string; name: string }[] }>("/supplier", {
        order_by: "name",
        order_dir: "asc",
        per_page: 9999,
      })
      .then((res) => setSuppliers(res.data || []));
  }, []);

  const debSearch = useDebouncedValue(search, 350);
  useEffect(() => {
    setPage(1);
  }, [debSearch, filterSupplier]);

  const {
    rows: paginated,
    total,
    isLoading: loading,
    isError,
    isFetching,
    refetch,
  } = useServerTableApi<CreditNote>({
    endpoint: "invoices",
    page,
    pageSize: PAGE_SIZE,
    search: debSearch,
    searchColumns: ["document_no", "buyer_name", "buyer_nif"],
    params: { document_type: "NC" },
    filters: { supplier_id: filterSupplier },
    sort: "created_at:desc",
  });

  const kpisQuery = useQuery({
    queryKey: ["credit_notes_kpis", debSearch, filterSupplier],
    staleTime: 30_000,
    queryFn: async () => {
      // /rpc/invoke devolve sempre {data: ...} — antes lia-se o envelope
      // inteiro em vez do valor, e com nomes de campo que nem sequer batiam
      // certo com o que o backend devolvia (total/total_amount vs
      // total_count/total_credited/active_count) — os 3 cartões ficavam
      // sempre a zeros.
      const res = await api.post<{
        data: {
          total_count: number;
          total_credited: number;
          active_count: number;
        };
      }>("/rpc/invoke", {
        name: "credit_notes_kpis",
        params: {
          _search: debSearch || null,
          _supplier_id: filterSupplier !== "all" ? filterSupplier : null,
        },
      });
      return res.data;
    },
  });

  const kpis = kpisQuery.data || {
    total_count: 0,
    total_credited: 0,
    active_count: 0,
  };
  const safeTotal = total ?? 0;
  const totalPages = Math.max(1, Math.ceil(safeTotal / PAGE_SIZE));

  const PaginationControls = () =>
    totalPages > 1 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t">
        <p className="text-xs text-muted-foreground">
          {safeTotal.toLocaleString("pt-AO")} registos • Página {page}/
          {totalPages}
          {isFetching && (
            <Loader2 className="h-3 w-3 animate-spin inline ml-2" />
          )}
        </p>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-heading font-bold flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> Notas de Crédito
          </h1>
          <p className="text-muted-foreground text-sm">
            Série NC — Anulações e devoluções. A emissão é feita pelo próprio
            fornecedor, para as suas facturas — esta página é só consulta.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {(kpis?.total_count ?? 0).toLocaleString("pt-AO")}
            </p>
            <p className="text-xs text-muted-foreground">Total NC Emitidas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {Number(kpis?.total_credited ?? 0).toLocaleString("pt-AO")} Kz
            </p>
            <p className="text-xs text-muted-foreground">Total Creditado</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {(kpis?.active_count ?? 0).toLocaleString("pt-AO")}
            </p>
            <p className="text-xs text-muted-foreground">Activas</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por número NC, nome ou código..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterSupplier} onValueChange={setFilterSupplier}>
          <SelectTrigger className="sm:w-64">
            <SelectValue placeholder="Todos os fornecedores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os fornecedores</SelectItem>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isError ? (
        <Card>
          <CardContent className="p-6">
            <ErrorState onRetry={() => refetch()} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nº NC</TableHead>
                    <TableHead>Comprador</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead className="text-right">Acções</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginated.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Nenhuma nota de crédito
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginated.map((cn) => (
                      <TableRow key={cn.id}>
                        <TableCell className="font-mono text-xs font-semibold text-primary">
                          {cn.document_no}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-sm">{cn.buyer_name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {cn.buyer_nif}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm max-w-[200px] truncate">
                          {cn.lines?.[0]?.reference_reason || "—"}
                        </TableCell>
                        <TableCell className="font-bold">
                          {Number(cn.total).toLocaleString("pt-AO")} Kz
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              cn.status === "communicated"
                                ? "default"
                                : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {cn.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(cn.created_at).toLocaleDateString("pt-AO")}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => setDetailNote(cn)}
                          >
                            <Eye className="h-3 w-3 mr-1" /> Ver
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="md:hidden divide-y divide-border">
              {loading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Carregando...
                </p>
              ) : paginated.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Nenhuma nota de crédito
                </p>
              ) : (
                paginated.map((cn) => (
                  <div
                    key={cn.id}
                    className="p-3 space-y-1.5"
                    onClick={() => setDetailNote(cn)}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {cn.document_no}
                      </span>
                      <Badge
                        variant={
                          cn.status === "communicated" ? "default" : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {cn.status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {cn.buyer_name}
                      </span>
                      <span className="font-bold text-sm">
                        {Number(cn.total).toLocaleString("pt-AO")} Kz
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {cn.lines?.[0]?.reference_reason || "—"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(cn.created_at).toLocaleDateString("pt-AO")}
                    </p>
                  </div>
                ))
              )}
            </div>

            <PaginationControls />
          </CardContent>
        </Card>
      )}

      <Dialog
        open={!!detailNote}
        onOpenChange={(o) => !o && setDetailNote(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{detailNote?.document_no}</DialogTitle>
          </DialogHeader>
          {detailNote && (
            <div className="space-y-3">
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="font-medium">{detailNote.buyer_name}</p>
                <p className="text-xs text-muted-foreground">
                  {detailNote.buyer_nif}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {detailNote?.created_at
                    ? new Date(detailNote.created_at).toLocaleString("pt-AO")
                    : "—"}
                </p>
              </div>
              <div>
                <Label className="text-xs">Motivo</Label>
                <p className="text-sm">
                  {detailNote.lines?.[0]?.reference_reason || "—"}
                </p>
              </div>
              <Separator />
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>
                    {Number(detailNote.subtotal).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>IVA</span>
                  <span>
                    {Number(detailNote.vat_amount).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between font-bold text-lg text-destructive">
                  <span>Total Creditado</span>
                  <span>
                    {Number(detailNote.total).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
              </div>
              <Badge
                variant={
                  detailNote.status === "communicated" ? "default" : "secondary"
                }
              >
                {detailNote.status}
              </Badge>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayNotasCredito;
