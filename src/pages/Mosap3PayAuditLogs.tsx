import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Shield,
  Search,
  Filter,
  Download,
  Clock,
  User,
  FileText,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { getErrorMessage } from "@/integrations/api/client";
import { auditApi, fetchAllAuditPages, type ApiAuditLog } from "@/integrations/api/audit";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { toast } from "sonner";
import { ErrorState } from "@/components/ui/error-state";

const PAGE_SIZE = 15;

type AuditLog = ApiAuditLog;

const ACTION_COLORS: Record<string, string> = {
  create: "bg-primary/10 text-primary border-primary/20",
  update: "bg-info/10 text-info border-info/20",
  delete: "bg-destructive/10 text-destructive border-destructive/20",
  stock_movement: "bg-warning/10 text-warning border-warning/20",
  login: "bg-success/10 text-success border-success/20",
};

const ACTION_LABELS: Record<string, string> = {
  create: "Criação",
  update: "Actualização",
  delete: "Eliminação",
  stock_movement: "Mov. Stock",
  login: "Login",
  sim_status_update: "Estado do SIM",
  pos_contact_manager_sim_blocked: "SIM bloqueado (POS)",
  orphan_phone_link: "Associar órfão",
  orphan_phone_unlink: "Desassociar órfão",
  orphan_phone_reconcile: "Reconciliar órfãos",
  province_review_generate: "Gerar revisão",
  province_review_apply: "Aplicar revisão",
  province_review_delete: "Eliminar revisão",
  anomalia_falso_positivo: "Anomalia: falso positivo",
};

const ENTITY_LABELS: Record<string, string> = {
  credit_note: "Nota de Crédito",
  pos_sale: "Venda POS",
  supplier_product: "Produto",
  supplier: "Fornecedor",
  farmer: "Produtor",
  orphan_phone: "Telefone órfão",
  province_review: "Revisão por província",
  anomalia: "Anomalia",
};

const Mosap3PayAuditLogs = () => {
  const [search, setSearch] = useState("");
  const [filterAction, setFilterAction] = useState("all");
  const [filterEntity, setFilterEntity] = useState("all");
  const [detailLog, setDetailLog] = useState<AuditLog | null>(null);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const debSearch = useDebouncedValue(search.trim(), 350);

  // Filtros, pesquisa e paginação na API (a auditoria cresce a cada acção).
  const params = {
    search: debSearch || undefined,
    action: filterAction === "all" ? undefined : filterAction,
    entity_type: filterEntity === "all" ? undefined : filterEntity,
  };

  useEffect(() => {
    setPage(1);
  }, [debSearch, filterAction, filterEntity]);

  const logsQuery = useQuery({
    queryKey: ["audit-logs", params, page],
    queryFn: () => auditApi.logs({ ...params, page, per_page: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });
  const today = new Date().toISOString().slice(0, 10);
  const todayQuery = useQuery({
    queryKey: ["audit-logs-today", today],
    queryFn: () => auditApi.logs({ from: today, to: today, per_page: 1 }),
    staleTime: 60_000,
  });

  const logs = logsQuery.data?.data ?? [];
  const total = logsQuery.data?.meta.total ?? 0;
  const totalPages = logsQuery.data?.meta.last_page ?? 1;
  const loading = logsQuery.isLoading;
  const loadError = logsQuery.error ? getErrorMessage(logsQuery.error) : null;
  const uniqueActions = logsQuery.data?.meta.facets?.actions ?? [];
  const uniqueEntities = logsQuery.data?.meta.facets?.entity_types ?? [];
  const paginated = logs;

  const exportCSV = async () => {
    setExporting(true);
    try {
      const all = await fetchAllAuditPages(auditApi.logs, params);
      const headers = ["Data", "Utilizador", "Acção", "Entidade", "ID", "Detalhes"];
      const rows = all.map((l) => [
        new Date(l.created_at).toLocaleString("pt-AO"),
        l.user_name || "—",
        l.action,
        l.entity_type,
        l.entity_id || "—",
        JSON.stringify(l.details || {}),
      ]);
      const csv = [headers, ...rows]
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
        .join("\n");
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit_logs_${today}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${all.length} registos exportados para CSV`);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const PaginationControls = () =>
    totalPages > 1 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t">
        <p className="text-xs text-muted-foreground">
          {total.toLocaleString("pt-AO")} registos • Página {page}/{totalPages}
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
            <Shield className="h-5 w-5 text-primary" /> Logs de Auditoria
          </h1>
          <p className="text-muted-foreground text-sm">
            Rastreabilidade completa de acções no sistema
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={exportCSV} disabled={exporting || total === 0}>
          <Download className="h-4 w-4" /> Exportar CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{total.toLocaleString("pt-AO")}</p>
            <p className="text-xs text-muted-foreground">
              {params.search || params.action || params.entity_type ? "Registos (filtro)" : "Total Registos"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {(todayQuery.data?.meta.total ?? 0).toLocaleString("pt-AO")}
            </p>
            <p className="text-xs text-muted-foreground">Hoje</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {uniqueActions.length}
            </p>
            <p className="text-xs text-muted-foreground">Tipos de Acção</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{uniqueEntities.length}</p>
            <p className="text-xs text-muted-foreground">Tipos de Entidade</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por utilizador, entidade..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterAction} onValueChange={setFilterAction}>
          <SelectTrigger className="w-[160px]">
            <span className="flex items-center gap-1">
              <Filter className="h-4 w-4" />
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas Acções</SelectItem>
            {uniqueActions.map((a) => (
              <SelectItem key={a} value={a}>
                {ACTION_LABELS[a] || a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterEntity} onValueChange={setFilterEntity}>
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas Entidades</SelectItem>
            {uniqueEntities.map((e) => (
              <SelectItem key={e} value={e}>
                {ENTITY_LABELS[e] || e}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loadError ? (
        <Card>
          <CardContent className="p-6">
            <ErrorState description={loadError} onRetry={() => logsQuery.refetch()} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data/Hora</TableHead>
                    <TableHead>Utilizador</TableHead>
                    <TableHead>Acção</TableHead>
                    <TableHead>Entidade</TableHead>
                    <TableHead>ID</TableHead>
                    <TableHead className="text-right">Detalhes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginated.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Nenhum registo
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginated.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(log.created_at).toLocaleString("pt-AO")}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="flex items-center gap-1">
                            <User className="h-3 w-3 text-muted-foreground" />
                            {log.user_name || "Sistema"}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${ACTION_COLORS[log.action] || ""}`}
                          >
                            {ACTION_LABELS[log.action] || log.action}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {ENTITY_LABELS[log.entity_type] || log.entity_type}
                        </TableCell>
                        <TableCell className="font-mono text-xs max-w-[120px] truncate">
                          {log.entity_id || "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => setDetailLog(log)}
                          >
                            <FileText className="h-3 w-3 mr-1" /> Ver
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-border">
              {loading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Carregando...
                </p>
              ) : paginated.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Nenhum registo
                </p>
              ) : (
                paginated.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 space-y-1.5"
                    onClick={() => setDetailLog(log)}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {log.user_name || "Sistema"}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${ACTION_COLORS[log.action] || ""}`}
                      >
                        {ACTION_LABELS[log.action] || log.action}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {ENTITY_LABELS[log.entity_type] || log.entity_type}
                      </span>
                      <span>
                        {new Date(log.created_at).toLocaleString("pt-AO")}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <PaginationControls />
          </CardContent>
        </Card>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!detailLog} onOpenChange={(o) => !o && setDetailLog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Detalhe do Registo</DialogTitle>
          </DialogHeader>
          {detailLog && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Data:</span>{" "}
                  <span className="font-medium">
                    {new Date(detailLog.created_at).toLocaleString("pt-AO")}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Utilizador:</span>{" "}
                  <span className="font-medium">
                    {detailLog.user_name || "Sistema"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Acção:</span>{" "}
                  <Badge
                    variant="outline"
                    className={`text-[10px] ${ACTION_COLORS[detailLog.action] || ""}`}
                  >
                    {ACTION_LABELS[detailLog.action] || detailLog.action}
                  </Badge>
                </div>
                <div>
                  <span className="text-muted-foreground">Entidade:</span>{" "}
                  <span className="font-medium">
                    {ENTITY_LABELS[detailLog.entity_type] ||
                      detailLog.entity_type}
                  </span>
                </div>
              </div>
              {detailLog.entity_id && (
                <div className="text-sm">
                  <span className="text-muted-foreground">ID:</span>{" "}
                  <code className="text-xs bg-muted px-1 py-0.5 rounded">
                    {detailLog.entity_id}
                  </code>
                </div>
              )}
              {detailLog.details &&
                Object.keys(detailLog.details).length > 0 && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      Detalhes:
                    </p>
                    <pre className="text-xs bg-muted p-3 rounded-lg overflow-auto max-h-48">
                      {JSON.stringify(detailLog.details, null, 2)}
                    </pre>
                  </div>
                )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayAuditLogs;
