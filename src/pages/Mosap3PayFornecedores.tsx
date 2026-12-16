import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Clock, LayoutGrid, List, MapPin, Monitor, Package, Plus, Search, Store, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import ListPager from "@/components/ListPager";
import SupplierDetail from "@/components/fornecedores/SupplierDetail";
import SupplierFormDialog from "@/components/fornecedores/SupplierFormDialog";
import { LIVE, SUPPLIERS_KEY } from "@/components/fornecedores/keys";
import { StatusBadge, SupplierLogo } from "@/components/fornecedores/shared";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { lookupsApi } from "@/integrations/api/lookups";
import { suppliersApi, SUPPLIER_STATUSES, STATUS_LABELS, type ApiSupplier, type SupplierStatus } from "@/integrations/api/suppliers";

const PAGE_SIZE = 12;
const ALL = "all";
const VIEW_KEY = "fornecedores-view";

const loadView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
};

/**
 * Fornecedores do MOSAP3Pay. A listagem, os filtros, os totais e todas as
 * regras vêm da API (/api/v1/suppliers); o detalhe abre em ?fornecedor=<id>.
 */
const Mosap3PayFornecedores = () => {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("fornecedor");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>(() => {
    const initial = params.get("status");
    return initial && (SUPPLIER_STATUSES as readonly string[]).includes(initial) ? initial : ALL;
  });
  const [province, setProvince] = useState<string>(params.get("province") ?? ALL);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"grid" | "list">(loadView);
  const [formOpen, setFormOpen] = useState(false);
  const debSearch = useDebouncedValue(search.trim(), 350);

  useEffect(() => { setPage(1); }, [debSearch, status, province]);
  useEffect(() => {
    try { localStorage.setItem(VIEW_KEY, view); } catch { /* sem armazenamento: não guarda a preferência */ }
  }, [view]);

  const { data: provinces = [] } = useQuery({ queryKey: ["lookups", "provinces"], queryFn: lookupsApi.provinces, staleTime: 10 * 60_000 });

  // O link do dashboard pode trazer o nome da província: converte para o id.
  useEffect(() => {
    if (province === ALL || provinces.length === 0 || provinces.some((p) => p.id === province)) return;
    const match = provinces.find((p) => p.name.toLowerCase() === province.toLowerCase());
    setProvince(match?.id ?? ALL);
  }, [province, provinces]);

  // Os registos chegam de fora (formulário público): sem os 5 min de cache
  // global, a lista atualiza ao abrir o ecrã e ao voltar ao separador.
  const { data: summary } = useQuery({ queryKey: [...SUPPLIERS_KEY, "summary"], queryFn: suppliersApi.summary, ...LIVE });
  const listQuery = useQuery({
    ...LIVE,
    queryKey: [...SUPPLIERS_KEY, "list", { debSearch, status, province, page }],
    queryFn: () => suppliersApi.list({
      search: debSearch || undefined,
      status: status === ALL ? undefined : (status as SupplierStatus),
      province_id: province === ALL || !provinces.some((p) => p.id === province) ? undefined : province,
      page,
      per_page: PAGE_SIZE,
    }),
    placeholderData: (prev) => prev,
  });

  const openSupplier = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("fornecedor", id);
    else next.delete("fornecedor");
    setParams(next);
  };

  const suppliers = listQuery.data?.data ?? [];
  const hasFilters = !!debSearch || status !== ALL || province !== ALL;
  const sortedProvinces = useMemo(() => [...provinces].sort((a, b) => a.name.localeCompare(b.name, "pt")), [provinces]);

  if (selectedId) {
    return <SupplierDetail supplierId={selectedId} onBack={() => openSupplier(null)} />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fornecedores"
        description="Empresas que vendem insumos aos agricultores no MOSAP3Pay: lojas, terminais POS e produtos."
        icon={Store}
        actions={hasPermission("suppliers.create") && (
          <Button onClick={() => setFormOpen(true)}><Plus className="mr-1 h-4 w-4" /> Novo fornecedor</Button>
        )}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title="Fornecedores" value={String(summary?.total ?? "—")} change={summary ? `${summary.by_status.ativo} ativos` : undefined} changeType="positive" icon={Store} />
        <StatCard title="Por aprovar" value={String(summary?.by_status.pendente ?? "—")} change={summary?.by_status.inativo ? `${summary.by_status.inativo} inativos` : undefined} icon={Clock} />
        <StatCard title="Produtos" value={String(summary?.products ?? "—")} icon={Package} />
        <StatCard title="Terminais POS" value={String(summary?.pos ?? "—")} change={summary ? `${summary.stores} lojas` : undefined} icon={Monitor} />
      </div>

      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nome, NIF, código, e-mail ou telefone" className="pl-8" aria-label="Pesquisar fornecedores" />
          </div>
          <div className="grid grid-cols-2 gap-3 md:flex">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="md:w-40" aria-label="Estado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os estados</SelectItem>
                {SUPPLIER_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={province} onValueChange={setProvince}>
              <SelectTrigger className="md:w-48" aria-label="Província"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as províncias</SelectItem>
                {sortedProvinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setStatus(ALL); setProvince(ALL); }}>
                <X className="mr-1 h-4 w-4" /> Limpar
              </Button>
            )}
            <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "grid" | "list")} className="ml-auto">
              <ToggleGroupItem value="grid" aria-label="Vista em grelha"><LayoutGrid className="h-4 w-4" /></ToggleGroupItem>
              <ToggleGroupItem value="list" aria-label="Vista em lista"><List className="h-4 w-4" /></ToggleGroupItem>
            </ToggleGroup>
          </div>
        </CardContent>
      </Card>

      {listQuery.isError ? (
        <ErrorState title="Não foi possível carregar os fornecedores" onRetry={() => listQuery.refetch()} />
      ) : listQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}
        </div>
      ) : suppliers.length === 0 ? (
        <EmptyState
          icon={Store}
          title={hasFilters ? "Nenhum fornecedor encontrado" : "Ainda não há fornecedores"}
          description={hasFilters ? "Ajuste a pesquisa ou os filtros." : "Registe o primeiro fornecedor para começar."}
          action={!hasFilters && hasPermission("suppliers.create") ? { label: "Novo fornecedor", onClick: () => setFormOpen(true) } : undefined}
        />
      ) : view === "grid" ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {suppliers.map((s) => <SupplierCard key={s.id} supplier={s} onOpen={() => openSupplier(s.id)} />)}
          </div>
          <ListPager
            meta={listQuery.data?.meta}
            onPageChange={setPage}
            loading={listQuery.isFetching && !listQuery.isLoading}
            className="rounded-2xl border bg-card"
          />
        </div>
      ) : (
        <Card className="overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fornecedor</TableHead>
                    <TableHead>NIF</TableHead>
                    <TableHead className="hidden lg:table-cell">Sede</TableHead>
                    <TableHead className="text-center">Produtos</TableHead>
                    <TableHead className="text-center">POS</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.map((s) => (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => openSupplier(s.id)}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <SupplierLogo url={s.logo_url} version={s.updated_at} className="h-9 w-9" />
                          <div className="min-w-0">
                            <div className="truncate font-medium">{s.name}</div>
                            <div className="truncate text-xs text-muted-foreground">{s.email ?? s.phone ?? ""}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-sm">{s.nif ?? "—"}</TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">{s.municipality?.name}, {s.municipality?.province?.name}</TableCell>
                      <TableCell className="text-center">{s.products_count ?? 0}</TableCell>
                      <TableCell className="text-center">{s.pos_count ?? 0}</TableCell>
                      <TableCell><StatusBadge status={s.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
          </div>
          <ListPager meta={listQuery.data?.meta} onPageChange={setPage} loading={listQuery.isFetching && !listQuery.isLoading} />
        </Card>
      )}

      <SupplierFormDialog open={formOpen} onOpenChange={setFormOpen} supplier={null} onSaved={(s) => openSupplier(s.id)} />
    </div>
  );
};

function SupplierCard({ supplier: s, onOpen }: { supplier: ApiSupplier; onOpen: () => void }) {
  const zones = s.provinces ?? [];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col gap-3 rounded-2xl border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-3">
        <SupplierLogo url={s.logo_url} version={s.updated_at} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold group-hover:text-primary">{s.name}</div>
          <div className="truncate text-xs text-muted-foreground">NIF {s.nif ?? "—"}</div>
        </div>
        <StatusBadge status={s.status} />
      </div>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
        <span className="truncate">{s.municipality?.name}, {s.municipality?.province?.name}</span>
      </div>
      {zones.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {zones.slice(0, 3).map((z) => <Badge key={z.id} variant="outline" className="text-[10px] font-normal">{z.name}</Badge>)}
          {zones.length > 3 && <Badge variant="outline" className="text-[10px] font-normal">+{zones.length - 3}</Badge>}
        </div>
      )}
      <div className="mt-auto grid grid-cols-3 divide-x rounded-xl border bg-muted/30 text-center">
        {[
          { label: "Produtos", value: s.products_count ?? 0 },
          { label: "Lojas", value: s.stores_count ?? 0 },
          { label: "POS", value: s.pos_count ?? 0 },
        ].map((c) => (
          <div key={c.label} className="py-2">
            <div className="text-sm font-semibold">{c.value}</div>
            <div className="text-[10px] text-muted-foreground">{c.label}</div>
          </div>
        ))}
      </div>
    </button>
  );
}

export default Mosap3PayFornecedores;
