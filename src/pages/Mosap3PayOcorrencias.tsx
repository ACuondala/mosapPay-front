import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Search, Download, Loader2, Filter, Eye, ExternalLink, History, RefreshCw } from "lucide-react";
import { fetchAllApiPages } from "@/integrations/api/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SimStatusBadge } from "@/components/cartoes-sim/SimStatusBadge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ErrorState } from "@/components/ui/error-state";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SIM_STATUSES } from "@/lib/reconciliation";

type AuditRow = {
  id: string;
  action: string;
  entity_id: string | null;
  entity_type: string;
  user_id: string | null;
  user_name: string | null;
  details: any;
  created_at: string;
};

const PAGE_SIZE = 25;
const ACTION = "pos_contact_manager_sim_blocked";
const HISTORY_LIMIT = 50;

const fetchOccurrences = () =>
  fetchAllApiPages<AuditRow>("/audit-log", {
    action: ACTION,
    order_by: "created_at",
    order_dir: "desc",
  });

const Mosap3PayOcorrencias = () => {
  const [allRows, setAllRows] = useState<AuditRow[]>([]);
  const allRowsRef = useRef<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [page, setPage] = useState(1);

  // Detail dialog state
  const [selected, setSelected] = useState<AuditRow | null>(null);

  // Auto-refresh state
  const [pendingRows, setPendingRows] = useState<AuditRow[] | null>(null);
  const [pendingNew, setPendingNew] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchOccurrences();
      setAllRows(data);
      allRowsRef.current = data;
      setLastUpdated(new Date());
      setPendingRows(null);
      setPendingNew(0);
    } catch (e) {
      console.error("[Ocorrencias] load error", e);
      setLoadError(e instanceof Error ? e : new Error("Erro ao carregar ocorrências"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reload = useCallback(() => {
    if (pendingRows) {
      setAllRows(pendingRows);
      allRowsRef.current = pendingRows;
      setLastUpdated(new Date());
      setPendingRows(null);
      setPendingNew(0);
    } else {
      load();
    }
  }, [pendingRows, load]);

  // Poll every 2 minutes for new occurrences without disrupting the current view.
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const data = await fetchOccurrences();
        const knownIds = new Set(allRowsRef.current.map((r) => r.id));
        const newCount = data.filter((r) => !knownIds.has(r.id)).length;
        if (newCount > 0) {
          setPendingRows(data);
          setPendingNew(newCount);
        }
      } catch (e) {
        console.error("[Ocorrencias] poll error", e);
      }
    }, 2 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Auto-merge new occurrences silently when on page 1 with no active filters.
  useEffect(() => {
    if (pendingNew === 0) return;
    const noFilters = !search && statusFilter === "all" && !dateFrom && !dateTo;
    if (page === 1 && noFilters) {
      const t = setTimeout(() => reload(), 1500);
      return () => clearTimeout(t);
    }
  }, [pendingNew, page, search, statusFilter, dateFrom, dateTo, reload]);

  // Reset to first page when filters change
  useEffect(() => setPage(1), [search, statusFilter, dateFrom, dateTo]);

  const filteredRows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return allRows.filter((r) => {
      if (s) {
        const haystack = [r.entity_id, r.user_name, r.details?.farmer_name, r.details?.phone]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(s)) return false;
      }
      if (statusFilter !== "all" && r.details?.sim_status !== statusFilter) return false;
      if (dateFrom) {
        const from = new Date(dateFrom);
        from.setHours(0, 0, 0, 0);
        if (new Date(r.created_at) < from) return false;
      }
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        if (new Date(r.created_at) > to) return false;
      }
      return true;
    });
  }, [allRows, search, statusFilter, dateFrom, dateTo]);

  const total = filteredRows.length;
  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / PAGE_SIZE)), [total]);
  const rows = useMemo(
    () => filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredRows, page]
  );

  const history = useMemo(() => {
    if (!selected?.entity_id) return [];
    return allRows.filter((r) => r.entity_id === selected.entity_id).slice(0, HISTORY_LIMIT);
  }, [allRows, selected?.entity_id]);

  const exportCsv = () => {
    const headers = ["Data", "Código", "Produtor", "Telefone", "Estado SIM", "Motivo", "Operador POS", "Destinatários"];
    const lines = filteredRows.map((r) =>
      [
        format(new Date(r.created_at), "yyyy-MM-dd HH:mm"),
        r.entity_id || "",
        r.details?.farmer_name || "",
        r.details?.phone || "",
        r.details?.sim_status || "",
        (r.details?.reason || "").replace(/[\n;]/g, " "),
        r.user_name || "",
        r.details?.recipients ?? "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(";")
    );
    const csv = [headers.join(";"), ...lines].join("\n");
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ocorrencias_sim_${format(new Date(), "yyyyMMdd_HHmm")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setDateFrom(undefined);
    setDateTo(undefined);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-warning" />
            Ocorrências do POS
          </h1>
          <p className="text-sm text-muted-foreground">
            Bloqueios reportados pelos operadores POS por SIM Barrado/Removido.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {lastUpdated && (
            <span className="hidden sm:inline text-xs text-muted-foreground">
              Atualizado {format(lastUpdated, "HH:mm:ss")}
            </span>
          )}
          <Button onClick={reload} variant="outline" size="sm" disabled={loading}>
            <RefreshCw className={cn("h-4 w-4 mr-2", loading && "animate-spin")} /> Atualizar
          </Button>
          <Button onClick={exportCsv} variant="outline" size="sm" disabled={!total}>
            <Download className="h-4 w-4 mr-2" />
            Exportar CSV
          </Button>
        </div>
      </div>

      {pendingNew > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 px-4 py-2 flex items-center justify-between gap-3">
          <div className="text-sm flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            <span>
              {pendingNew} nova{pendingNew > 1 ? "s" : ""} ocorrência{pendingNew > 1 ? "s" : ""} disponíve{pendingNew > 1 ? "is" : "l"}.
            </span>
          </div>
          <Button size="sm" onClick={reload}>
            <RefreshCw className="h-4 w-4 mr-2" /> Ver agora
          </Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Filter className="h-4 w-4" /> Filtros
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Código, nome, telefone ou operador…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue placeholder="Estado SIM" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os estados</SelectItem>
              {SIM_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateFrom ? format(dateFrom, "dd/MM/yyyy") : "Data inicial"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus locale={pt} className={cn("p-3 pointer-events-auto")} />
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("justify-start text-left font-normal", !dateTo && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateTo ? format(dateTo, "dd/MM/yyyy") : "Data final"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus locale={pt} className={cn("p-3 pointer-events-auto")} />
            </PopoverContent>
          </Popover>
          <div className="md:col-span-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>{total} ocorrência(s)</span>
            <Button variant="ghost" size="sm" onClick={clearFilters}>Limpar filtros</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loadError ? (
            <ErrorState error={loadError} onRetry={load} className="p-12" />
          ) : loading ? (
            <div className="p-12 flex items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> A carregar ocorrências…
            </div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">Nenhuma ocorrência encontrada.</div>
          ) : (
            <>
              {/* Desktop */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Código</TableHead>
                      <TableHead>Produtor</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Estado SIM</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead>Operador POS</TableHead>
                      <TableHead className="text-right">Destinatários</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap text-xs">
                          {format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{r.entity_id}</TableCell>
                        <TableCell>{r.details?.farmer_name || "—"}</TableCell>
                        <TableCell className="text-xs">{r.details?.phone || "—"}</TableCell>
                        <TableCell><SimStatusBadge status={r.details?.sim_status || "Desconhecido"} /></TableCell>
                        <TableCell className="max-w-[260px] text-xs">{r.details?.reason || "—"}</TableCell>
                        <TableCell className="text-xs">{r.user_name || "—"}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant="secondary">{r.details?.recipients ?? 0}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setSelected(r)}>
                            <Eye className="h-4 w-4 mr-1" /> Detalhe
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile */}
              <div className="md:hidden divide-y">
                {rows.map((r) => (
                  <div key={r.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs">{r.entity_id}</span>
                      <SimStatusBadge status={r.details?.sim_status || "Desconhecido"} />
                    </div>
                    <div className="font-medium">{r.details?.farmer_name || "—"}</div>
                    <div className="text-xs text-muted-foreground">{r.details?.phone || "—"}</div>
                    <div className="text-xs">{r.details?.reason || "—"}</div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                      <span>{format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}</span>
                      <span>POS: {r.user_name || "—"}</span>
                    </div>
                    <div className="pt-2">
                      <Button variant="outline" size="sm" className="w-full" onClick={() => setSelected(r)}>
                        <Eye className="h-4 w-4 mr-2" /> Ver detalhe
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between p-4 border-t">
                  <span className="text-sm text-muted-foreground">Página {page} de {totalPages}</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Detalhe da ocorrência
            </DialogTitle>
            <DialogDescription>
              Bloqueio reportado pelo operador POS — {selected && format(new Date(selected.created_at), "dd/MM/yyyy HH:mm")}
            </DialogDescription>
          </DialogHeader>

          {selected && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Código</div>
                  <div className="font-mono">{selected.entity_id || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Estado SIM</div>
                  <SimStatusBadge status={selected.details?.sim_status || "Desconhecido"} />
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Produtor</div>
                  <div className="font-medium">{selected.details?.farmer_name || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Telefone</div>
                  <div>{selected.details?.phone || "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-xs text-muted-foreground">Motivo</div>
                  <div className="text-sm">{selected.details?.reason || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Operador POS</div>
                  <div>{selected.user_name || "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Destinatários</div>
                  <Badge variant="secondary">{selected.details?.recipients ?? 0}</Badge>
                </div>
              </div>

              <Separator />

              <div>
                <div className="flex items-center gap-2 text-sm font-semibold mb-2">
                  <History className="h-4 w-4" /> Histórico deste produtor
                  <Badge variant="outline" className="ml-1">{history.length}</Badge>
                </div>
                {history.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-2">Sem outras ocorrências.</div>
                ) : (
                  <ScrollArea className="h-48 rounded-md border">
                    <ul className="divide-y">
                      {history.map((h) => (
                        <li
                          key={h.id}
                          className={cn(
                            "p-3 text-xs space-y-1",
                            h.id === selected.id && "bg-muted/50"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono">{format(new Date(h.created_at), "dd/MM/yyyy HH:mm")}</span>
                            <SimStatusBadge status={h.details?.sim_status || "Desconhecido"} />
                          </div>
                          <div className="text-muted-foreground">{h.details?.reason || "—"}</div>
                          <div className="text-muted-foreground">POS: {h.user_name || "—"}</div>
                        </li>
                      ))}
                    </ul>
                  </ScrollArea>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setSelected(null)}>Fechar</Button>
            {selected?.entity_id && (
              <Button asChild>
                <Link to={`/agricultores/${selected.entity_id}`} onClick={() => setSelected(null)}>
                  <ExternalLink className="h-4 w-4 mr-2" /> Abrir ficha do produtor
                </Link>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayOcorrencias;
