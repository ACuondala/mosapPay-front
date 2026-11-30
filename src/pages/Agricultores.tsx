import { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import { Plus, Search, Download, Eye, Edit, Package, ChevronLeft, ChevronRight, Trash2, RotateCcw, MoreHorizontal, Wallet, ArrowUp, ArrowDown, ArrowUpDown, AlertTriangle, Loader2 } from "lucide-react";
import FarmerAvatar from "@/components/FarmerAvatar";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton, CardListSkeleton } from "@/components/ui/loading-skeletons";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import FarmerRegistrationForm from "@/components/FarmerRegistrationForm";
import FarmerFinancialSummaryDialog from "@/components/FarmerFinancialSummaryDialog";
import BulkImportDialog from "@/components/agricultores/BulkImportDialog";
import { toast } from "sonner";
import { ErrorState } from "@/components/ui/error-state";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { parseAmount as parsePtAo, formatKzCompact } from "@/lib/numberFormat";
import { getErrorMessage } from "@/integrations/api/client";
import { FARMER_STATUSES, farmersApi, type ApiFarmer, type FarmerFilters, type FarmerStatus } from "@/integrations/api/farmers";
import {
  useFarmers, useMunicipalityOptions, usePatecOptions, useProvinceOptions, useRemoveFarmer, useRestoreFarmer,
} from "@/hooks/useFarmers";

const PAGE_SIZE = 15;

const fmtKz = (s: string | null | undefined): string => formatKzCompact(s);

const statusDotClass = (status: string): string => {
  const s = status?.toLowerCase();
  if (s === "ativo") return "bg-success";
  if (s === "validado" || s === "aprovado") return "bg-info";
  if (s === "pendente") return "bg-warning";
  return "bg-destructive";
};

const provinceName = (f: ApiFarmer) => f.municipality?.province?.name ?? "—";

/** Estado mostrado: um agricultor removido aparece como "Removido". */
const displayStatus = (f: ApiFarmer) => (f.is_removed ? "Removido" : f.status);

const Agricultores = () => {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [filterPatec, setFilterPatec] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterProvince, setFilterProvince] = useState("all");
  const [filterMunicipality, setFilterMunicipality] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingFarmer, setEditingFarmer] = useState<ApiFarmer | null>(null);
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<ApiFarmer | null>(null);
  const [summaryTarget, setSummaryTarget] = useState<ApiFarmer | null>(null);
  const [sortBy, setSortBy] = useState<"name" | "recebido" | "usado">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [exporting, setExporting] = useState(false);

  const debouncedSearch = useDebouncedValue(search, 300);
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("farmers.create");
  const canUpdate = hasPermission("farmers.update");
  const canDelete = hasPermission("farmers.delete");
  const canExport = hasPermission("farmers.export");

  const { data: provinces = [] } = useProvinceOptions();
  const { data: municipalities = [] } = useMunicipalityOptions(filterProvince !== "all" ? filterProvince : undefined);
  const { data: patecs = [] } = usePatecOptions(false);
  const removeFarmer = useRemoveFarmer();
  const restoreFarmer = useRestoreFarmer();

  // ?province= (ex.: links do dashboard) aceita o id ou o nome da província.
  const provinceParam = searchParams.get("province");
  useEffect(() => {
    if (!provinceParam || provinces.length === 0) return;
    const match = provinces.find((p) => p.id === provinceParam || p.name.toLowerCase() === provinceParam.toLowerCase());
    if (match) setFilterProvince(match.id);
  }, [provinceParam, provinces]);

  useEffect(() => { setFilterMunicipality("all"); }, [filterProvince]);
  useEffect(() => { setPage(1); }, [debouncedSearch, filterPatec, filterStatus, filterProvince, filterMunicipality, sortBy, sortDir]);

  const handleSort = (col: "name" | "recebido" | "usado") => {
    if (sortBy === col) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortBy(col); setSortDir(col === "name" ? "asc" : "desc"); }
  };

  const SortIcon = ({ col }: { col: "name" | "recebido" | "usado" }) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />;
  };

  // Filtros da API. O acesso por província/ECA é aplicado pelo servidor.
  const filters: FarmerFilters = useMemo(() => ({
    search: debouncedSearch.trim() || undefined,
    province_id: filterProvince !== "all" ? filterProvince : undefined,
    municipality_id: filterMunicipality !== "all" ? filterMunicipality : undefined,
    patec_id: filterPatec !== "all" ? filterPatec : undefined,
    status: filterStatus !== "all" && filterStatus !== "Removido" ? (filterStatus as FarmerStatus) : undefined,
    removed: filterStatus === "Removido" ? "only" : undefined,
  }), [debouncedSearch, filterProvince, filterMunicipality, filterPatec, filterStatus]);

  const listQuery = useFarmers({ ...filters, page, per_page: PAGE_SIZE });

  const rawRows = useMemo(() => listQuery.data?.data ?? [], [listQuery.data]);
  const total = listQuery.data?.meta.total ?? 0;

  // A API ordena por nome; Recebido/Usado ordenam a página actual.
  const paginated = useMemo(() => {
    const rows = sortBy === "name" && sortDir === "desc" ? [...rawRows].reverse() : rawRows;
    if (sortBy === "name") return rows;
    return [...rows].sort((a, b) => {
      const av = parsePtAo(sortBy === "recebido" ? a.valor_recebido : a.total_gasto);
      const bv = parsePtAo(sortBy === "recebido" ? b.valor_recebido : b.total_gasto);
      return sortDir === "asc" ? av - bv : bv - av;
    });
  }, [rawRows, sortBy, sortDir]);

  const totalPages = Math.max(1, listQuery.data?.meta.last_page ?? 1);

  // Sugestões de pesquisa (a partir da página actual)
  const suggestions = useMemo(() => {
    if (!showSearchSuggestions || debouncedSearch.length < 2) return [];
    return rawRows.slice(0, 8);
  }, [rawRows, showSearchSuggestions, debouncedSearch]);

  // CSV: só carrega tudo quando o utilizador clica "Exportar"
  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const all = await farmersApi.listAll(filters);
      const headers = ["Código", "Nome", "BI", "Telefone", "Província", "Município", "Escola", "PATEC", "Estado", "Recebido", "Usado", "Saldo"];
      const rows = all.map((f) => [
        f.code, f.full_name, f.bi ?? "", f.phone ?? "", provinceName(f), f.municipality?.name ?? "", f.eca?.name ?? "",
        f.patec?.code ?? "", displayStatus(f), f.valor_recebido, f.total_gasto, f.saldo_final,
      ]);
      const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `agricultores_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click(); URL.revokeObjectURL(url);
      toast.success(`${all.length.toLocaleString("pt-AO")} agricultores exportados`);
    } catch (e) {
      toast.error("Erro ao exportar: " + getErrorMessage(e));
    }
    setExporting(false);
  };

  const handleEdit = (farmer: ApiFarmer) => {
    setEditingFarmer(farmer);
    setDialogOpen(true);
  };

  const handleCloseDialog = (open: boolean) => {
    setDialogOpen(open);
    if (!open) setEditingFarmer(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await removeFarmer.mutateAsync(deleteTarget.id);
      toast.success(`${deleteTarget.full_name} foi removido`);
    } catch (e) {
      toast.error("Erro ao remover agricultor: " + getErrorMessage(e));
    }
    setDeleteTarget(null);
  };

  const handleRestore = async (farmer: ApiFarmer) => {
    try {
      await restoreFarmer.mutateAsync(farmer.id);
      toast.success(`${farmer.full_name} foi restaurado`);
    } catch (e) {
      toast.error("Erro ao restaurar agricultor: " + getErrorMessage(e));
    }
  };

  const hasFilters = filterProvince !== "all" || filterMunicipality !== "all" || filterStatus !== "all" || filterPatec !== "all";
  const loading = listQuery.isLoading;
  const fetching = listQuery.isFetching && !loading;

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="page-title text-lg md:text-2xl">Agricultores</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-1 hidden sm:block">Registo e gestão de produtores do MOSAP3</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {canCreate && <BulkImportDialog />}
          {canCreate && (
            <Button className="gap-2" size="sm" onClick={() => { setEditingFarmer(null); setDialogOpen(true); }}>
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo Agricultor</span>
              <span className="sm:hidden">Novo</span>
            </Button>
          )}
        </div>
        <FarmerRegistrationForm open={dialogOpen} onOpenChange={handleCloseDialog} editData={editingFarmer} />
      </div>

      {listQuery.isError && (
        <ErrorState onRetry={() => listQuery.refetch()} />
      )}

      <Card className="p-3 md:p-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 md:gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
            <Input
              placeholder="Pesquisar nome, código, BI ou telefone..."
              className="pl-10 text-sm"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setShowSearchSuggestions(e.target.value.length >= 2); }}
              onFocus={() => search.length >= 2 && setShowSearchSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSearchSuggestions(false), 200)}
            />
            {showSearchSuggestions && suggestions.length > 0 && (
              <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {suggestions.map((s) => (
                  <Link
                    key={s.id}
                    to={`/agricultores/${s.code}`}
                    className="flex items-center gap-2 px-3 py-2 hover:bg-accent text-sm border-b border-border last:border-0"
                  >
                    <FarmerAvatar photoUrl={s.photos.frontal} name={s.full_name} size="h-7 w-7" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{s.full_name}</p>
                      <p className="text-xs text-muted-foreground">{s.code} • {provinceName(s)} • {s.phone || "—"}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filterProvince} onValueChange={setFilterProvince}>
              <SelectTrigger className="w-full sm:w-36 text-xs md:text-sm"><SelectValue placeholder="Província" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas províncias</SelectItem>
                {provinces.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterMunicipality} onValueChange={setFilterMunicipality} disabled={municipalities.length === 0}>
              <SelectTrigger className="w-full sm:w-40 text-xs md:text-sm"><SelectValue placeholder="Município" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos municípios</SelectItem>
                {municipalities.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-full sm:w-32 text-xs md:text-sm"><SelectValue placeholder="Estado" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos estados</SelectItem>
                {FARMER_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>{status}</SelectItem>
                ))}
                <SelectItem value="Removido">Removido</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterPatec} onValueChange={setFilterPatec}>
              <SelectTrigger className="w-full sm:w-36 text-xs md:text-sm">
                <Package className="h-3.5 w-3.5 mr-1.5 flex-shrink-0" />
                <SelectValue placeholder="PATEC" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos PATEC</SelectItem>
                {patecs.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasFilters && (
              <Button variant="ghost" size="sm" className="text-xs h-9" onClick={() => { setFilterProvince("all"); setFilterMunicipality("all"); setFilterStatus("all"); setFilterPatec("all"); }}>
                Limpar filtros
              </Button>
            )}
            {canExport && (
              <Button variant="outline" size="icon" className="flex-shrink-0 ml-auto" onClick={handleExportCSV} title="Exportar CSV (respeita filtros)" disabled={exporting}>
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card className={`p-0 overflow-hidden transition-opacity ${fetching ? "opacity-70" : ""}`}>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    <button onClick={() => handleSort("name")} className="inline-flex items-center gap-1 hover:text-foreground transition-colors uppercase">
                      Agricultor <SortIcon col="name" />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Telefone</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Província</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Escola</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">PATEC</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    <button onClick={() => handleSort("recebido")} className="inline-flex items-center gap-1 hover:text-foreground transition-colors uppercase ml-auto">
                      Recebido <SortIcon col="recebido" />
                    </button>
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    <button onClick={() => handleSort("usado")} className="inline-flex items-center gap-1 hover:text-foreground transition-colors uppercase ml-auto">
                      Usado <SortIcon col="usado" />
                    </button>
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider w-12">Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <TableRowsSkeleton rows={6} cols={8} />
                ) : paginated.length === 0 ? (
                  <tr><td colSpan={8} className="p-0"><EmptyState size="sm" icon={Search} description="Não foram encontrados agricultores com os filtros actuais." /></td></tr>
                ) : (
                  <TooltipProvider delayDuration={200}>
                    {paginated.map((f) => (
                      <tr key={f.id} className={`border-b border-border last:border-0 hover:bg-muted/30 transition-colors ${f.is_removed ? "opacity-60" : ""}`}>
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <FarmerAvatar photoUrl={f.photos.frontal} name={f.full_name} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${statusDotClass(displayStatus(f))}`} aria-label={displayStatus(f)} />
                                  </TooltipTrigger>
                                  <TooltipContent>{displayStatus(f)}</TooltipContent>
                                </Tooltip>
                                <p className="font-medium truncate">{f.full_name}</p>
                              </div>
                              <p className="text-xs text-muted-foreground">{f.code}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{f.phone || "—"}</td>
                        <td className="px-4 py-3">
                          {provinceName(f)}
                          {f.municipality && <p className="text-xs text-muted-foreground">{f.municipality.name}</p>}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{f.eca?.name || "—"}</td>
                        <td className="px-4 py-3">
                          {f.patec ? <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary" title={f.patec.name}>{f.patec.code}</span> : "—"}
                        </td>
                        {(() => {
                          const recebido = parsePtAo(f.valor_recebido);
                          const usado = parsePtAo(f.total_gasto);
                          const semRecebido = usado > 0 && recebido === 0;
                          const excede = recebido > 0 && usado > recebido;
                          const inconsistente = semRecebido || excede;
                          const motivo = semRecebido
                            ? "Tem valor usado mas não tem recebido registado"
                            : `Usado excede o recebido em ${formatKzCompact(String(usado - recebido))}`;
                          return (
                            <>
                              <td className="px-4 py-3 text-right font-medium text-success tabular-nums">{fmtKz(f.valor_recebido)}</td>
                              <td className={`px-4 py-3 text-right font-medium tabular-nums ${inconsistente ? "text-destructive" : "text-warning"}`}>
                                <span className="inline-flex items-center gap-1.5 justify-end">
                                  {inconsistente && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <AlertTriangle className="h-3.5 w-3.5 text-destructive flex-shrink-0" aria-label="Inconsistência" />
                                      </TooltipTrigger>
                                      <TooltipContent>{motivo}</TooltipContent>
                                    </Tooltip>
                                  )}
                                  {fmtKz(f.total_gasto)}
                                </span>
                              </td>
                            </>
                          );
                        })()}
                        <td className="px-4 py-3 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                                <span className="sr-only">Abrir menu</span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <Link to={`/agricultores/${f.code}`}>
                                  <Eye className="h-4 w-4 mr-2" /> Ver
                                </Link>
                              </DropdownMenuItem>
                              {canUpdate && !f.is_removed && (
                                <DropdownMenuItem onClick={() => handleEdit(f)}>
                                  <Edit className="h-4 w-4 mr-2" /> Editar
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => setSummaryTarget(f)}>
                                <Wallet className="h-4 w-4 mr-2" /> Resumo financeiro
                              </DropdownMenuItem>
                              {canDelete && <DropdownMenuSeparator />}
                              {canDelete && (f.is_removed ? (
                                <DropdownMenuItem onClick={() => handleRestore(f)} className="text-success focus:text-success">
                                  <RotateCcw className="h-4 w-4 mr-2" /> Restaurar
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => setDeleteTarget(f)} className="text-destructive focus:text-destructive">
                                  <Trash2 className="h-4 w-4 mr-2" /> Remover
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                  </TooltipProvider>
                )}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-border">
            {loading ? (
              <CardListSkeleton count={5} />
            ) : paginated.length === 0 ? (
              <EmptyState size="sm" icon={Search} description="Não foram encontrados agricultores com os filtros actuais." />
            ) : paginated.map((f) => (
              <div key={f.id} className="p-3 flex items-center gap-3">
                <FarmerAvatar photoUrl={f.photos.frontal} name={f.full_name} size="h-10 w-10" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm truncate">{f.full_name}</p>
                    <span className={`text-[10px] flex-shrink-0 ${
                      f.is_removed ? "badge-suspended" :
                      f.status === "Ativo" ? "badge-active" :
                      f.status === "Validado" || f.status === "Aprovado" ? "badge-info" :
                      f.status === "Pendente" ? "badge-pending" : "badge-suspended"
                    }`}>{displayStatus(f)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                    <span className="font-mono">{f.code}</span>
                    <span>•</span>
                    <span className="truncate">{provinceName(f)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 flex-shrink-0">
                  <Link to={`/agricultores/${f.code}`}>
                    <Button variant="ghost" size="icon" className="h-8 w-8"><Eye className="h-4 w-4" /></Button>
                  </Link>
                  {canUpdate && !f.is_removed && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(f)}><Edit className="h-4 w-4" /></Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSummaryTarget(f)} title="Resumo financeiro"><Wallet className="h-4 w-4" /></Button>
                  {canDelete && (f.is_removed ? (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-success hover:text-success" onClick={() => handleRestore(f)} title="Restaurar"><RotateCcw className="h-4 w-4" /></Button>
                  ) : (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteTarget(f)} title="Remover"><Trash2 className="h-4 w-4" /></Button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 md:px-6 py-3 border-t border-border flex items-center justify-between text-xs md:text-sm text-muted-foreground">
            <span>
              {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} de {total.toLocaleString("pt-AO")} agricultores
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-sm font-medium">{page} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </Card>
      </motion.div>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover agricultor?</AlertDialogTitle>
            <AlertDialogDescription>
              O produtor <strong>{deleteTarget?.full_name}</strong> ({deleteTarget?.code}) deixa de aparecer nas listagens. Os dados associados (parcelas, produção, incentivos, documentos) são mantidos e pode restaurá-lo a qualquer momento (filtro "Removido").
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FarmerFinancialSummaryDialog
        farmer={summaryTarget}
        open={!!summaryTarget}
        onOpenChange={(o) => !o && setSummaryTarget(null)}
      />
    </div>
  );
};

export default Agricultores;
