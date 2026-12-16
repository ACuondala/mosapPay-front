import { useEffect, useMemo, useState } from "react";
import { Smartphone, Search, Download, Pencil, History, Loader2 } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getErrorMessage } from "@/integrations/api/client";
import { lookupsApi } from "@/integrations/api/lookups";
import { simCardsApi, SIM_STATUSES, type ApiSimCard, type SimCardParams, type SimStatus } from "@/integrations/api/simCards";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SimStatusBadge } from "@/components/cartoes-sim/SimStatusBadge";
import { EditarSimStatusDialog } from "@/components/cartoes-sim/EditarSimStatusDialog";
import { SimStatusHistoryDrawer } from "@/components/cartoes-sim/SimStatusHistoryDrawer";

type Farmer = ApiSimCard;

const PAGE_SIZE = 50;

const Mosap3PayCartoesSim = () => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [provFilter, setProvFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Farmer | null>(null);
  const [history, setHistory] = useState<Farmer | null>(null);
  const [exporting, setExporting] = useState(false);

  const debSearch = useDebouncedValue(search.trim(), 350);

  useEffect(() => { setPage(1); }, [debSearch, statusFilter, provFilter]);

  const params: SimCardParams = useMemo(
    () => ({
      search: debSearch || undefined,
      sim_status: statusFilter === "all" ? undefined : (statusFilter as SimStatus),
      province_id: provFilter === "all" ? undefined : provFilter,
    }),
    [debSearch, statusFilter, provFilter]
  );

  // Lista, pesquisa e contagens por estado vêm da API (já filtradas pelo acesso do utilizador).
  const listQuery = useQuery({
    queryKey: ["sim-cards", params, page],
    queryFn: () => simCardsApi.list({ ...params, page, per_page: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const provincesQuery = useQuery({
    queryKey: ["lookup-provinces"],
    staleTime: 5 * 60_000,
    queryFn: lookupsApi.provinces,
  });

  const rows = listQuery.data?.data ?? [];
  const total = listQuery.data?.meta.total ?? 0;
  const totalPages = listQuery.data?.meta.last_page ?? 1;
  const isLoading = listQuery.isLoading;
  const isFetching = listQuery.isFetching;
  const provinces = provincesQuery.data ?? [];

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all: Farmer[] = [];
      let current = 1;
      let last = 1;
      do {
        const res = await simCardsApi.list({ ...params, page: current, per_page: 100 });
        all.push(...res.data);
        last = res.meta.last_page;
        current++;
      } while (current <= last);
      const header = ["Código", "Nome", "Telefone", "Província", "Município", "ECA", "Estado SIM", "Última alteração", "Fonte"];
      const csv = [header, ...all.map((r) => [
        r.code, r.full_name, r.phone || "", r.province || "", r.municipality || "", r.eca || "",
        r.sim_status,
        r.sim_status_updated_at ? new Date(r.sim_status_updated_at).toLocaleString("pt-AO") : "",
        r.sim_status_source || "",
      ])].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `cartoes_sim_${Date.now()}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const summary = listQuery.data?.summary;
  const counts = {
    activo: summary?.["Activo"] ?? 0,
    pendente: summary?.["Pendente"] ?? 0,
    pre_activo: summary?.["Pré activo"] ?? 0,
    pre_desactivado: summary?.["Pré desactivado"] ?? 0,
    desactivado: summary?.["Desactivado"] ?? 0,
    barrado: summary?.["Barrado"] ?? 0,
    removido: summary?.["Removido"] ?? 0,
    desconhecido: summary?.["Desconhecido"] ?? 0,
  };

  const KPI = ({ label, value, status }: { label: string; value: number; status: string }) => (
    <Card>
      <CardContent className="p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="flex items-center justify-between mt-1">
          <p className="text-2xl font-bold">{value.toLocaleString("pt-AO")}</p>
          <SimStatusBadge status={status} />
        </div>
      </CardContent>
    </Card>
  );

  const onSaved = () => { listQuery.refetch(); };

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold flex items-center gap-2">
            <Smartphone className="h-7 w-7 text-primary" />
            Cartões SIM
          </h1>
          <p className="text-muted-foreground text-sm">
            Estado dos cartões SIM dos agricultores (sincronizado via reconciliação ou edição manual).
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={exporting || total === 0}>
          {exporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
          Exportar CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Activos" value={counts.activo} status="Activo" />
        <KPI label="Pendentes" value={counts.pendente} status="Pendente" />
        <KPI label="Pré activo" value={counts.pre_activo} status="Pré activo" />
        <KPI label="Pré desactivado" value={counts.pre_desactivado} status="Pré desactivado" />
        <KPI label="Desactivado" value={counts.desactivado} status="Desactivado" />
        <KPI label="Barrados" value={counts.barrado} status="Barrado" />
        <KPI label="Removidos" value={counts.removido} status="Removido" />
        <KPI label="Desconhecido" value={counts.desconhecido} status="Desconhecido" />
      </div>

      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Pesquisar nome, telefone, código ou BI…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger><SelectValue placeholder="Estado SIM" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os estados</SelectItem>
              {SIM_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={provFilter} onValueChange={setProvFilter}>
            <SelectTrigger><SelectValue placeholder="Província" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as províncias</SelectItem>
              {provinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center p-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Província / Município</TableHead>
                      <TableHead>ECA</TableHead>
                      <TableHead>Estado SIM</TableHead>
                      <TableHead>Última alteração</TableHead>
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.code}>
                        <TableCell className="font-mono text-xs">{r.phone || "—"}</TableCell>
                        <TableCell>{r.full_name}</TableCell>
                        <TableCell className="text-xs">
                          {r.province || "—"}<br />
                          <span className="text-muted-foreground">{r.municipality || "—"}</span>
                        </TableCell>
                        <TableCell className="text-xs">{r.eca || "—"}</TableCell>
                        <TableCell>
                          <SimStatusBadge status={r.sim_status} />
                          {r.sim_status_source && (
                            <Badge variant="outline" className="ml-1 text-[10px]">{r.sim_status_source}</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.sim_status_updated_at ? new Date(r.sim_status_updated_at).toLocaleString("pt-AO") : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="icon" variant="ghost" onClick={() => setEdit(r)} title="Alterar estado">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" onClick={() => setHistory(r)} title="Histórico">
                            <History className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground p-6">Nenhum resultado</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden divide-y">
                {rows.map((r) => (
                  <div key={r.code} className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{r.full_name}</span>
                      <SimStatusBadge status={r.sim_status} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.phone || "—"} · {r.province || "—"} / {r.municipality || "—"}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => setEdit(r)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />Alterar
                      </Button>
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => setHistory(r)}>
                        <History className="h-3.5 w-3.5 mr-1" />Histórico
                      </Button>
                    </div>
                  </div>
                ))}
                {rows.length === 0 && (
                  <p className="text-center text-muted-foreground p-6 text-sm">Nenhum resultado</p>
                )}
              </div>

              <div className="flex items-center justify-between p-3 border-t text-sm">
                <span className="text-muted-foreground">
                  {total.toLocaleString("pt-AO")} resultados · página {page}/{totalPages}
                  {isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
                  <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Seguinte</Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <EditarSimStatusDialog
        farmer={edit}
        open={!!edit}
        onOpenChange={(v) => !v && setEdit(null)}
        onSaved={onSaved}
      />
      <SimStatusHistoryDrawer
        farmerId={history?.id || null}
        farmerCode={history?.code}
        farmerName={history?.full_name}
        open={!!history}
        onOpenChange={(v) => !v && setHistory(null)}
      />
    </div>
  );
};

export default Mosap3PayCartoesSim;
