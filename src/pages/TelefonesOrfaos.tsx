import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { farmersApi, type ApiFarmer } from "@/integrations/api/farmers";
import {
  orphanPhonesApi,
  type ApiOrphanPhone,
  type OrphanFilter,
} from "@/integrations/api/orphanPhones";
import { useDebouncedValue } from "@/hooks/useServerTable";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  PhoneOff, Download, Link2, Search, RefreshCw, Unlink,
  AlertTriangle, Sparkles, UserCheck, Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";

const formatKz = (n: number) =>
  new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-AO", { dateStyle: "short", timeStyle: "short" }) : "—";

const FILTERS: { key: OrphanFilter; label: string }[] = [
  { key: "pendentes", label: "Pendentes" },
  { key: "auto", label: "Auto" },
  { key: "manual", label: "Manuais" },
  { key: "todos", label: "Todos" },
];

function OriginBadge({ origin, small }: { origin: ApiOrphanPhone["origin"]; small?: boolean }) {
  const size = small ? "text-xs" : "";
  if (origin === "auto") {
    return (
      <Badge variant="outline" className={`border-success/40 text-success ${size}`}>
        <Sparkles className="h-3 w-3 mr-1" /> Auto
      </Badge>
    );
  }
  if (origin === "manual") {
    return (
      <Badge variant="outline" className={`border-primary/40 text-primary ${size}`}>
        <UserCheck className="h-3 w-3 mr-1" /> Manual
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={`border-warning/40 text-warning ${size}`}>
      <AlertTriangle className="h-3 w-3 mr-1" /> Pendente
    </Badge>
  );
}

/**
 * Pagamentos Unitel Money sem agricultor. Listagem, totais, reconciliação,
 * associação (credita o agricultor) e desassociação (estorna) são feitos
 * pela API — o browser não mexe em saldos.
 */
export default function TelefonesOrfaos() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<OrphanFilter>("pendentes");
  const [linkDialog, setLinkDialog] = useState<ApiOrphanPhone | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<ApiOrphanPhone | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [exporting, setExporting] = useState(false);
  const debSearch = useDebouncedValue(search.trim(), 350);

  useEffect(() => { setPage(1); }, [filter, debSearch, pageSize]);

  const query = useQuery({
    queryKey: ["orphan-phones", filter, debSearch, page, pageSize],
    queryFn: () => orphanPhonesApi.list({ origin: filter, search: debSearch || undefined, page, per_page: pageSize }),
    placeholderData: keepPreviousData,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["orphan-phones"] });

  const reconcile = useMutation({
    mutationFn: orphanPhonesApi.reconcile,
    onSuccess: (r) => {
      toast.success(
        `Reconciliação concluída — ${r.linked} associados (${formatKz(r.linked_amount)} Kz), ${r.still_pending} ainda pendentes${r.ambiguous ? `, ${r.ambiguous} ambíguos` : ""}`,
      );
      refresh();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const unlink = useMutation({
    mutationFn: (row: ApiOrphanPhone) => orphanPhonesApi.unlink(row.id),
    onSuccess: (_, row) => {
      toast.success(`Associação removida — ${formatKz(row.amount)} Kz estornados a ${row.farmer?.full_name ?? "agricultor"}.`);
      setUnlinkTarget(null);
      refresh();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await orphanPhonesApi.exportCsv({ origin: filter, search: debSearch || undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `telefones_orfaos_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const rows = query.data?.data ?? [];
  const total = query.data?.meta.total ?? 0;
  const totalPages = query.data?.meta.last_page ?? 1;
  const totals = query.data?.summary;
  const loading = query.isLoading;
  const lastLoaded = query.dataUpdatedAt ? new Date(query.dataUpdatedAt) : null;

  const actionFor = (r: ApiOrphanPhone, mobile = false) =>
    r.farmer ? (
      <Button size="sm" variant="ghost" onClick={() => setUnlinkTarget(r)} title="Desassociar">
        <Unlink className={`h-4 w-4 ${mobile ? "mr-1" : ""}`} /> {mobile && "Desassociar"}
      </Button>
    ) : (
      <Button size="sm" variant="outline" onClick={() => setLinkDialog(r)}>
        <Link2 className="h-4 w-4 mr-1" /> Associar
      </Button>
    );

  return (
    <div className="p-4 md:p-6 space-y-4">
      <PageHeader
        title="Telefones Órfãos"
        description="Pagamentos Unitel Money sem agricultor associado na base de dados"
        icon={PhoneOff}
        actions={
          <>
            {lastLoaded && (
              <span className="hidden md:inline text-xs text-muted-foreground mr-2">
                Actualizado às {lastLoaded.toLocaleTimeString("pt-AO")}
              </span>
            )}
            <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline ml-1">Atualizar</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => reconcile.mutate()}
              disabled={reconcile.isPending || loading || !totals?.pending_count}
              title="Associar os pendentes cujo telefone corresponde a um único agricultor"
            >
              <Wand2 className={`h-4 w-4 ${reconcile.isPending ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline ml-1">Reconciliar pendentes</span>
            </Button>
            <Button size="sm" onClick={exportCsv} disabled={exporting || total === 0}>
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline ml-1">Exportar CSV</span>
            </Button>
          </>
        }
      />

      {totals && totals.auto_count > 0 && (
        <Card className="p-3 border-success/40 bg-success/5 flex items-start gap-3">
          <Sparkles className="h-5 w-5 text-success shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-medium text-success">Reconciliação automática</div>
            <div className="text-muted-foreground">
              <strong>{totals.auto_count.toLocaleString("pt-AO")}</strong> telefones associados
              automaticamente ({formatKz(totals.auto_amount)} Kz) pelo número de telefone.
              {totals.pending_count > 0 ? (
                <> Restam <strong className="text-warning">{totals.pending_count}</strong> casos
                  ({formatKz(totals.pending_amount)} Kz) para revisão manual.</>
              ) : (
                <> Não restam casos pendentes.</>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Total de órfãos</div>
          <div className="text-2xl font-bold mt-1">{(totals?.count ?? 0).toLocaleString("pt-AO")}</div>
          <div className="text-xs text-muted-foreground mt-1">{formatKz(totals?.amount ?? 0)} Kz</div>
        </Card>
        <Card className={`p-4 ${totals?.pending_count ? "border-warning/40 bg-warning/5" : "border-muted"}`}>
          <div className="text-xs text-warning flex items-center gap-1">
            {!!totals?.pending_count && <AlertTriangle className="h-3 w-3" />} Pendentes
          </div>
          <div className="text-2xl font-bold mt-1">{(totals?.pending_count ?? 0).toLocaleString("pt-AO")}</div>
          <div className="text-xs text-muted-foreground mt-1">{formatKz(totals?.pending_amount ?? 0)} Kz</div>
        </Card>
        <Card className="p-4 border-success/30">
          <div className="text-xs text-success flex items-center gap-1">
            <Sparkles className="h-3 w-3" /> Auto-associados
          </div>
          <div className="text-2xl font-bold mt-1">{(totals?.auto_count ?? 0).toLocaleString("pt-AO")}</div>
          <div className="text-xs text-muted-foreground mt-1">{formatKz(totals?.auto_amount ?? 0)} Kz</div>
        </Card>
        <Card className="p-4 border-primary/30">
          <div className="text-xs text-primary flex items-center gap-1">
            <UserCheck className="h-3 w-3" /> Manuais
          </div>
          <div className="text-2xl font-bold mt-1">{(totals?.manual_count ?? 0).toLocaleString("pt-AO")}</div>
          <div className="text-xs text-muted-foreground mt-1">{formatKz(totals?.manual_amount ?? 0)} Kz</div>
        </Card>
      </div>

      <Card className="p-3 flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por telefone, código ou nome do agricultor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1 flex-wrap">
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              size="sm"
              variant={filter === f.key ? "default" : "outline"}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.error ? (
          <ErrorState description={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : loading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            Nenhum telefone encontrado com os filtros actuais.
          </div>
        ) : (
          <TooltipProvider delayDuration={200}>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Telefone</TableHead>
                    <TableHead className="text-right">Valor (Kz)</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead>Agricultor</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Notas</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono">{r.phone}</TableCell>
                      <TableCell className="text-right font-medium">{formatKz(r.amount)}</TableCell>
                      <TableCell><OriginBadge origin={r.origin} /></TableCell>
                      <TableCell>
                        {r.farmer ? (
                          <div className="text-sm">
                            <span className="font-mono">{r.farmer.code}</span>
                            <div className="text-xs text-muted-foreground">{r.farmer.full_name}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(r.linked_at)}
                        {r.linked_by && <div>por {r.linked_by}</div>}
                      </TableCell>
                      <TableCell className="max-w-[220px]">
                        {r.notes ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-xs text-muted-foreground line-clamp-1 cursor-help">{r.notes}</span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-sm">{r.notes}</TooltipContent>
                          </Tooltip>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{actionFor(r)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="md:hidden divide-y">
              {rows.map((r) => (
                <div key={r.id} className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-medium">{r.phone}</div>
                      <div className="text-sm text-muted-foreground">{formatKz(r.amount)} Kz</div>
                    </div>
                    <OriginBadge origin={r.origin} small />
                  </div>
                  {r.farmer && (
                    <div className="text-xs font-mono text-muted-foreground">
                      → {r.farmer.code} · {r.farmer.full_name} <span className="ml-1">({formatDate(r.linked_at)})</span>
                    </div>
                  )}
                  {r.notes && <div className="text-xs text-muted-foreground line-clamp-2">{r.notes}</div>}
                  <div className="flex justify-end">{actionFor(r, true)}</div>
                </div>
              ))}
            </div>

            <PaginationBar
              page={page}
              totalPages={totalPages}
              pageSize={pageSize}
              total={total}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </TooltipProvider>
        )}
      </Card>

      <LinkDialog row={linkDialog} onClose={() => setLinkDialog(null)} onLinked={refresh} />

      <AlertDialog open={!!unlinkTarget} onOpenChange={(o) => !o && setUnlinkTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desassociar o telefone {unlinkTarget?.phone}?</AlertDialogTitle>
            <AlertDialogDescription>
              Os <strong>{unlinkTarget && formatKz(unlinkTarget.amount)} Kz</strong> creditados a{" "}
              <strong>{unlinkTarget?.farmer?.full_name}</strong> ({unlinkTarget?.farmer?.code}) vão ser
              estornados do valor recebido e do saldo, e o telefone volta a ficar pendente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlink.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={unlink.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (unlinkTarget) unlink.mutate(unlinkTarget);
              }}
            >
              {unlink.isPending ? "A desassociar…" : "Desassociar e estornar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ───────────────────── Dialog de associação manual ───────────────────── */

function LinkDialog({
  row,
  onClose,
  onLinked,
}: {
  row: ApiOrphanPhone | null;
  onClose: () => void;
  onLinked: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ApiFarmer | null>(null);
  const [popOpen, setPopOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debQuery = useDebouncedValue(query.trim(), 250);

  useEffect(() => {
    setQuery("");
    setSelected(null);
    setError(null);
  }, [row?.id]);

  const farmersQuery = useQuery({
    queryKey: ["orphan-link-farmers", debQuery],
    queryFn: () => farmersApi.list({ search: debQuery, per_page: 20 }),
    enabled: debQuery.length >= 2,
  });
  const results = farmersQuery.data?.data ?? [];

  const link = useMutation({
    mutationFn: () => orphanPhonesApi.link(row!.id, selected!.id),
    onSuccess: () => {
      toast.success(`Associado a ${selected?.full_name}: ${row && formatKz(row.amount)} Kz creditados.`);
      onLinked();
      onClose();
    },
    onError: (e) => setError(getFieldErrors(e).farmer_id ?? getErrorMessage(e)),
  });

  const province = (f: ApiFarmer) => f.municipality?.province?.name ?? null;

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Associar telefone órfão</DialogTitle>
          <DialogDescription>
            Telefone <span className="font-mono font-medium">{row?.phone}</span> recebeu{" "}
            <strong>{row && formatKz(row.amount)} Kz</strong>. Selecione o agricultor a quem
            este pagamento pertence.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Popover open={popOpen} onOpenChange={setPopOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full justify-start" type="button">
                {selected ? (
                  <span className="truncate">
                    <span className="font-mono">{selected.code}</span> — {selected.full_name}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Pesquisar agricultor...</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[460px] p-0" align="start">
              <Command shouldFilter={false}>
                <CommandInput placeholder="Nome, código, BI ou telefone..." value={query} onValueChange={setQuery} />
                <CommandList>
                  {farmersQuery.isFetching && <div className="p-3 text-sm text-muted-foreground">A procurar...</div>}
                  {!farmersQuery.isFetching && debQuery.length < 2 && (
                    <div className="p-3 text-sm text-muted-foreground">Escreva pelo menos 2 caracteres.</div>
                  )}
                  {!farmersQuery.isFetching && debQuery.length >= 2 && results.length === 0 && (
                    <CommandEmpty>Sem resultados.</CommandEmpty>
                  )}
                  <CommandGroup>
                    {results.map((f) => (
                      <CommandItem
                        key={f.id}
                        onSelect={() => {
                          setSelected(f);
                          setError(null);
                          setPopOpen(false);
                        }}
                      >
                        <div className="flex flex-col">
                          <span>
                            <span className="font-mono text-xs">{f.code}</span> — {f.full_name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {f.phone || "sem telefone"} · {province(f) || "—"}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

          {selected && (
            <Card className="p-3 bg-muted/40 text-sm space-y-1">
              <div>
                <span className="text-muted-foreground">Nome: </span>
                <strong>{selected.full_name}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Telefone na BD: </span>
                <span className="font-mono">{selected.phone || "—"}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Província: </span>
                {province(selected) || "—"}
              </div>
              <div className="text-xs text-warning mt-2">
                Esta operação soma {row && formatKz(row.amount)} Kz ao valor recebido e ao saldo do
                agricultor, com registo no histórico de saldos.
              </div>
            </Card>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={link.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => link.mutate()} disabled={!selected || link.isPending}>
            {link.isPending ? "A associar..." : "Confirmar associação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────── Paginação ───────────────────── */
function PaginationBar({
  page, totalPages, pageSize, total, onPage, onPageSize,
}: {
  page: number; totalPages: number; pageSize: number; total: number;
  onPage: (p: number) => void; onPageSize: (s: number) => void;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-3 border-t text-xs text-muted-foreground">
      <div>
        A mostrar <strong>{from.toLocaleString("pt-AO")}–{to.toLocaleString("pt-AO")}</strong> de{" "}
        <strong>{total.toLocaleString("pt-AO")}</strong>
      </div>
      <div className="flex items-center gap-2">
        <span>Por página:</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-8 rounded border bg-background px-2"
        >
          {[25, 50, 100, 200].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={() => onPage(1)} disabled={page <= 1}>«</Button>
        <Button size="sm" variant="outline" onClick={() => onPage(page - 1)} disabled={page <= 1}>‹</Button>
        <span className="px-2">Página <strong>{page}</strong> / {totalPages}</span>
        <Button size="sm" variant="outline" onClick={() => onPage(page + 1)} disabled={page >= totalPages}>›</Button>
        <Button size="sm" variant="outline" onClick={() => onPage(totalPages)} disabled={page >= totalPages}>»</Button>
      </div>
    </div>
  );
}
