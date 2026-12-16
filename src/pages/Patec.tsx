import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BarChart as RechartsBarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import { Package, Search, Filter, Edit2, Eye, CheckSquare, X, Check, ChevronLeft, ChevronRight, Wheat, Loader2, Users, AlertCircle, Sprout, Leaf, TreeDeciduous, BarChart, MapPin, Shuffle, CalendarDays, Carrot, Apple, Cherry, Flower2, Bird, Beef, PawPrint, Rabbit, PiggyBank, type LucideIcon } from "lucide-react";
import { getErrorMessage } from "@/integrations/api/client";
import { farmersApi, type ApiFarmer, type ApiMunicipality, type FarmerFilters } from "@/integrations/api/farmers";
import { lookupsApi } from "@/integrations/api/lookups";
import type { ApiProvince } from "@/integrations/api/auth";
import { patecsApi, type PatecAssignTarget, type PatecDistributeResult, type PatecRegionCounts, type PatecSummary } from "@/integrations/api/patecs";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { TableRowsSkeleton, CardListSkeleton } from "@/components/ui/loading-skeletons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useAutoRetryOnError } from "@/hooks/useAutoRetryOnError";
import { ErrorState } from "@/components/ui/error-state";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePatecs, type Patec } from "@/hooks/usePatecs";
import { useSeasons } from "@/hooks/useSeasons";
import PatecsTab from "@/components/patec/PatecsTab";
import SeasonsTab from "@/components/patec/SeasonsTab";
import PatecCompositionDialog from "@/components/patec/PatecCompositionDialog";

const patecMeta: Record<number, { color: string; icon: LucideIcon; gradient: string; chartFill: string }> = {
  1: { color: "bg-amber-100 text-amber-800 border-amber-300", icon: Wheat, gradient: "from-amber-500 to-orange-500", chartFill: "hsl(38, 92%, 50%)" },
  2: { color: "bg-emerald-100 text-emerald-800 border-emerald-300", icon: Sprout, gradient: "from-emerald-500 to-teal-500", chartFill: "hsl(160, 84%, 39%)" },
  3: { color: "bg-violet-100 text-violet-800 border-violet-300", icon: Leaf, gradient: "from-violet-500 to-purple-500", chartFill: "hsl(263, 70%, 50%)" },
  4: { color: "bg-lime-100 text-lime-800 border-lime-300", icon: TreeDeciduous, gradient: "from-lime-500 to-green-600", chartFill: "hsl(84, 81%, 44%)" },
  5: { color: "bg-stone-100 text-stone-800 border-stone-300", icon: Flower2, gradient: "from-stone-400 to-zinc-500", chartFill: "hsl(220, 9%, 55%)" },
  6: { color: "bg-orange-100 text-orange-800 border-orange-300", icon: Apple, gradient: "from-orange-500 to-rose-500", chartFill: "hsl(20, 90%, 55%)" },
  7: { color: "bg-yellow-100 text-yellow-800 border-yellow-300", icon: Cherry, gradient: "from-yellow-500 to-amber-600", chartFill: "hsl(48, 95%, 50%)" },
  8: { color: "bg-rose-100 text-rose-800 border-rose-300", icon: Flower2, gradient: "from-rose-500 to-pink-600", chartFill: "hsl(340, 82%, 55%)" },
  9: { color: "bg-orange-100 text-orange-800 border-orange-300", icon: Carrot, gradient: "from-orange-600 to-red-500", chartFill: "hsl(14, 88%, 52%)" },
  10: { color: "bg-green-100 text-green-800 border-green-300", icon: Leaf, gradient: "from-green-500 to-emerald-600", chartFill: "hsl(142, 71%, 42%)" },
  11: { color: "bg-sky-100 text-sky-800 border-sky-300", icon: Bird, gradient: "from-sky-500 to-cyan-600", chartFill: "hsl(199, 89%, 48%)" },
  12: { color: "bg-red-100 text-red-800 border-red-300", icon: Beef, gradient: "from-red-500 to-rose-600", chartFill: "hsl(0, 84%, 55%)" },
  13: { color: "bg-amber-100 text-amber-900 border-amber-400", icon: PawPrint, gradient: "from-amber-600 to-yellow-700", chartFill: "hsl(35, 92%, 45%)" },
  14: { color: "bg-slate-100 text-slate-800 border-slate-300", icon: Rabbit, gradient: "from-slate-400 to-zinc-500", chartFill: "hsl(215, 16%, 50%)" },
  15: { color: "bg-pink-100 text-pink-800 border-pink-300", icon: PiggyBank, gradient: "from-pink-400 to-rose-500", chartFill: "hsl(340, 75%, 60%)" },
};

const FALLBACK_PATEC_META = { gradient: "from-slate-400 to-slate-600", icon: Package, chartFill: "hsl(215, 16%, 47%)", color: "bg-muted text-muted-foreground border-border" };

const getPatecVisual = (p: { legacy_number: number | null }) => {
  if (p.legacy_number != null && patecMeta[p.legacy_number]) return patecMeta[p.legacy_number];
  return FALLBACK_PATEC_META;
};

const PAGE_SIZE = 15;

type RegionScope = "provincia" | "municipio" | "escola";

/** Agricultor seleccionado: guardado à parte porque a selecção atravessa páginas. */
type SelectedFarmer = { id: string; code: string; full_name: string; patecIds: string[] };

type AssignReport = { patecCode: string; scope: string; matched: number; assigned: number; skipped: number };

const patecIdsOf = (f: ApiFarmer) => (f.patecs ?? []).map((p) => p.id);

const Patec = () => {
  const { hasPermission, authReady, user } = useAuth();
  const canAssign = hasPermission("farmers.update");
  const canManage = hasPermission("patecs.manage");
  const [searchParams] = useSearchParams();

  // Catálogo, períodos e listas geográficas
  const { patecs, loading: patecsLoading, error: patecsError, refetch: refetchPatecs } = usePatecs();
  const { seasons, links, refetch: refetchSeasons } = useSeasons();
  const [provinces, setProvinces] = useState<ApiProvince[]>([]);
  const [municipalities, setMunicipalities] = useState<ApiMunicipality[]>([]);

  // Filtros (aplicados pela API)
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterPatec, setFilterPatec] = useState<string>("all"); // "all" | "none" | patec id
  const [filterProvince, setFilterProvince] = useState<string>("all"); // "all" | province id
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>("all");
  const [page, setPage] = useState(1);

  // Dados vindos da API
  const [summary, setSummary] = useState<PatecSummary | null>(null);
  const [farmers, setFarmers] = useState<ApiFarmer[]>([]);
  const [meta, setMeta] = useState<{ total: number; last_page: number }>({ total: 0, last_page: 1 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [composingPatec, setComposingPatec] = useState<Patec | null>(null);
  const [compositionSearch, setCompositionSearch] = useState("");

  // Edição dos pacotes de um agricultor
  const [editFarmer, setEditFarmer] = useState<ApiFarmer | null>(null);
  const [editPatecIds, setEditPatecIds] = useState<Set<string>>(new Set());

  // Selecção em lote
  const [selected, setSelected] = useState<Map<string, SelectedFarmer>>(new Map());
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkPatecId, setBulkPatecId] = useState<string>("");
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  // Atribuição por região
  const [regionDialogOpen, setRegionDialogOpen] = useState(false);
  const [regionScope, setRegionScope] = useState<RegionScope>("provincia");
  const [regionValues, setRegionValues] = useState<string[]>([]);
  const [regionPatecId, setRegionPatecId] = useState<string>("");
  const [regionConfirmOpen, setRegionConfirmOpen] = useState(false);
  // Produtores (do âmbito do utilizador) por região; null = a carregar ou indisponível
  const [regionCounts, setRegionCounts] = useState<PatecRegionCounts | null>(null);
  const [regionCountsLoading, setRegionCountsLoading] = useState(false);

  const [assignReport, setAssignReport] = useState<AssignReport | null>(null);

  // Distribuição aleatória
  const [randomConfirmOpen, setRandomConfirmOpen] = useState(false);
  const [randomReport, setRandomReport] = useState<(PatecDistributeResult & { province: string; season: string }) | null>(null);

  const patecById = useMemo(() => new Map(patecs.map((p) => [p.id, p])), [patecs]);
  const sortedPatecs = useMemo(() => [...patecs].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)), [patecs]);

  // Pacotes que se podem atribuir no período escolhido (a API volta a validar)
  const patecsForSeason = useMemo(() => {
    const active = sortedPatecs.filter((p) => p.is_active);
    if (selectedSeasonId === "all") return active;
    return active.filter((p) => links.some((l) => l.season_id === selectedSeasonId && l.patec_id === p.id));
  }, [sortedPatecs, links, selectedSeasonId]);

  const seasonId = selectedSeasonId === "all" ? null : selectedSeasonId;
  const provinceId = filterProvince === "all" ? null : filterProvince;
  const provinceName = provinces.find((p) => p.id === provinceId)?.name;
  const seasonName = seasonId ? seasons.find((s) => s.id === seasonId)?.name ?? "—" : "Todos os períodos";

  // Listas geográficas para os filtros e a atribuição por região
  useEffect(() => {
    if (!authReady || !user) return;
    lookupsApi.provinces().then(setProvinces).catch(() => setProvinces([]));
    farmersApi.municipalities().then(setMunicipalities).catch(() => setMunicipalities([]));
  }, [authReady, user?.id]);

  // Filtros iniciais vindos do URL (?province=nome|id, ?patec=código|nº legado)
  useEffect(() => {
    const p = searchParams.get("province");
    if (p && provinces.length) {
      const match = provinces.find((x) => x.id === p || x.name === p);
      if (match) setFilterProvince(match.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provinces.length]);

  useEffect(() => {
    const p = searchParams.get("patec");
    if (p === "none") setFilterPatec("none");
    else if (p && patecs.length) {
      const match = patecs.find((x) => x.id === p || x.code === p || String(x.legacy_number) === p);
      if (match) setFilterPatec(match.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patecs.length]);

  // Período por defeito: o activo que está a decorrer
  useEffect(() => {
    if (selectedSeasonId !== "all" || seasons.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const current = seasons.find((s) => s.is_active && today >= s.start_date && today <= s.end_date);
    if (current) setSelectedSeasonId(current.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasons]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { setPage(1); }, [debouncedSearch, filterPatec, filterProvince]);

  const fetchSummary = useCallback(async () => {
    try {
      setSummary(await patecsApi.summary(provinceId));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    }
  }, [provinceId]);

  const fetchFarmers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const filters: FarmerFilters = { page, per_page: PAGE_SIZE };
    if (debouncedSearch) filters.search = debouncedSearch;
    if (provinceId) filters.province_id = provinceId;
    if (filterPatec === "none") filters.without_patec = true;
    else if (filterPatec !== "all") filters.patec_id = filterPatec;
    try {
      const res = await farmersApi.list(filters);
      setFarmers(res.data);
      setMeta({ total: res.meta.total, last_page: res.meta.last_page });
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, provinceId, filterPatec]);

  useEffect(() => {
    if (!authReady || !user) return;
    fetchFarmers();
  }, [authReady, user?.id, fetchFarmers]);

  useEffect(() => {
    if (!authReady || !user) return;
    fetchSummary();
  }, [authReady, user?.id, fetchSummary]);

  const reload = () => {
    fetchFarmers();
    fetchSummary();
    refetchPatecs();
  };

  useAutoRetryOnError(loadError, reload);

  const countsById = useMemo(
    () => Object.fromEntries((summary?.patecs ?? []).map((p) => [p.id, p.farmers_count])),
    [summary],
  );
  const stats = {
    total: summary?.total ?? 0,
    semPatec: summary?.unassigned ?? 0,
    assigned: summary?.assigned ?? 0,
  };

  // ---- Selecção ------------------------------------------------------------

  const toggleSelect = (f: ApiFarmer) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(f.id)) next.delete(f.id);
      else next.set(f.id, { id: f.id, code: f.code, full_name: f.full_name, patecIds: patecIdsOf(f) });
      return next;
    });
  };

  const isPageSelected = farmers.length > 0 && farmers.every((f) => selected.has(f.id));

  const togglePage = () => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (isPageSelected) farmers.forEach((f) => next.delete(f.id));
      else farmers.forEach((f) => next.set(f.id, { id: f.id, code: f.code, full_name: f.full_name, patecIds: patecIdsOf(f) }));
      return next;
    });
  };

  // ---- Acções (todas executadas pela API) -------------------------------------

  const handleSavePatec = async () => {
    if (!editFarmer) return;
    setSaving(true);
    try {
      await patecsApi.syncFarmer(editFarmer.id, Array.from(editPatecIds), seasonId);
      toast.success(`Pacotes de ${editFarmer.full_name} actualizados`);
      setEditFarmer(null);
      reload();
    } catch (err) {
      toast.error("Erro ao gravar pacotes", { description: getErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const runAssign = async (patecId: string, target: PatecAssignTarget, scopeLabel: string) => {
    const patec = patecById.get(patecId);
    if (!patec) return false;
    setSaving(true);
    try {
      const result = await patecsApi.assign(patecId, target, seasonId);
      setAssignReport({ ...result, patecCode: patec.code, scope: scopeLabel });
      toast.success(`${patec.code} adicionado a ${result.assigned} produtor(es)`);
      reload();
      return true;
    } catch (err) {
      toast.error("Erro ao atribuir", { description: getErrorMessage(err) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSave = async () => {
    if (!bulkPatecId || selected.size === 0) return;
    const ok = await runAssign(bulkPatecId, { farmer_ids: Array.from(selected.keys()) }, `${selected.size} seleccionado(s)`);
    setBulkConfirmOpen(false);
    if (ok) {
      setBulkDialogOpen(false);
      setBulkPatecId("");
      setSelected(new Map());
    }
  };

  useEffect(() => {
    if (!regionDialogOpen) return;
    let cancelled = false;
    setRegionCountsLoading(true);
    patecsApi.regions()
      .then((counts) => { if (!cancelled) setRegionCounts(counts); })
      .catch(() => { if (!cancelled) setRegionCounts(null); })
      .finally(() => { if (!cancelled) setRegionCountsLoading(false); });
    return () => { cancelled = true; };
  }, [regionDialogOpen]);

  const regionOptions = useMemo(() => {
    const counts = regionCounts
      ? regionScope === "provincia" ? regionCounts.provinces : regionScope === "municipio" ? regionCounts.municipalities : regionCounts.ecas
      : null;
    const list: { id: string; name: string; hint?: string }[] =
      regionScope === "provincia"
        ? provinces.map((p) => ({ id: p.id, name: p.name }))
        : regionScope === "municipio"
          ? municipalities.map((m) => ({ id: m.id, name: m.name, hint: provinces.find((p) => p.id === m.province_id)?.name }))
          : provinces.flatMap((p) => (p.ecas ?? []).map((e) => ({ id: e.id, name: e.name, hint: p.name })));
    // Sem contagens (erro), nada fica bloqueado: o back-end recusa as regiões vazias.
    return list
      .map((o) => ({ ...o, count: counts ? counts[o.id] ?? 0 : null }))
      .sort((a, b) => Number(b.count !== 0) - Number(a.count !== 0) || a.name.localeCompare(b.name));
  }, [regionScope, provinces, municipalities, regionCounts]);

  const selectableRegions = regionOptions.filter((o) => o.count !== 0);
  const regionFarmers = regionCounts
    ? regionOptions.filter((o) => regionValues.includes(o.id)).reduce((sum, o) => sum + (o.count ?? 0), 0)
    : null;

  const regionLabel = regionScope === "provincia" ? "Províncias" : regionScope === "municipio" ? "Municípios" : "Escolas";

  const handleRegionAssign = async () => {
    if (!regionPatecId || regionValues.length === 0) return;
    const key = regionScope === "provincia" ? "province_ids" : regionScope === "municipio" ? "municipality_ids" : "eca_ids";
    const names = regionOptions.filter((o) => regionValues.includes(o.id)).map((o) => o.name);
    const ok = await runAssign(regionPatecId, { [key]: regionValues }, `${regionLabel}: ${names.join(", ")}`);
    setRegionConfirmOpen(false);
    if (ok) {
      setRegionDialogOpen(false);
      setRegionValues([]);
      setRegionPatecId("");
    }
  };

  const handleRandomReassign = async () => {
    setSaving(true);
    try {
      const result = await patecsApi.distribute({ province_id: provinceId, season_id: seasonId });
      toast.success(`Distribuídos ${result.total} produtor(es) aleatoriamente`);
      setRandomReport({ ...result, province: provinceName ?? "Todas as províncias", season: seasonName });
      reload();
    } catch (err) {
      toast.error("Erro ao distribuir", { description: getErrorMessage(err) });
    } finally {
      setSaving(false);
      setRandomConfirmOpen(false);
    }
  };

  const openEdit = (f: ApiFarmer) => {
    setEditFarmer(f);
    setEditPatecIds(new Set(patecIdsOf(f)));
  };

  const renderPatecBadges = (f: ApiFarmer, empty: React.ReactNode, className?: string) => {
    const list = f.patecs ?? [];
    if (list.length === 0) return empty;
    return (
      <div className={cn("flex flex-wrap gap-1", className)}>
        {list.map((p) => (
          <Badge key={p.id} variant="outline" className={`text-[10px] ${p.legacy_number ? patecMeta[p.legacy_number]?.color || "" : ""}`}>{p.code}</Badge>
        ))}
      </div>
    );
  };

  const selectedList = Array.from(selected.values());
  const bulkAlreadyHas = selectedList.filter((f) => f.patecIds.includes(bulkPatecId)).length;

  return (
    <div className="space-y-6">
      <Tabs defaultValue="atribuicao" className="space-y-6">
        <TabsList>
          <TabsTrigger value="atribuicao">Atribuição</TabsTrigger>
          <TabsTrigger value="pacotes">Pacotes</TabsTrigger>
          <TabsTrigger value="epocas">Períodos Agrícolas</TabsTrigger>
        </TabsList>

        <TabsContent value="pacotes">
          <PatecsTab
            patecs={patecs}
            seasons={seasons}
            links={links}
            isAdmin={canManage}
            refetch={() => { refetchPatecs(); refetchSeasons(); }}
          />
        </TabsContent>

        <TabsContent value="epocas">
          <SeasonsTab
            seasons={seasons}
            patecs={patecs}
            links={links}
            isAdmin={canManage}
            refetch={() => { refetchSeasons(); refetchPatecs(); }}
          />
        </TabsContent>

        <TabsContent value="atribuicao" className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center">
              <Package className="h-5 w-5 text-primary-foreground" />
            </div>
            Pacotes Tecnológicos
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Gestão e atribuição dos pacotes tecnológicos aos produtores — Ano de Arranque MOSAP III
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2 flex-wrap">
          <Users className="h-3.5 w-3.5" />
          <span><strong className="text-foreground">{stats.total}</strong> produtores registados</span>
          {provinceName && (
            <>
              <span className="text-border">|</span>
              <MapPin className="h-3.5 w-3.5" />
              <span className="font-medium text-foreground">{provinceName}</span>
            </>
          )}
          {stats.semPatec > 0 && (
            <>
              <span className="text-border">|</span>
              <AlertCircle className="h-3.5 w-3.5 text-destructive" />
              <span className="text-destructive font-medium">{stats.semPatec} sem PATEC</span>
            </>
          )}
        </div>
      </div>

      {/* Stats cards — um cartão por PATEC + Total + Sem PATEC */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <Card className={`cursor-pointer transition-all hover:shadow-md ${filterPatec === "all" ? "ring-2 ring-primary/30 border-primary/50" : "hover:border-primary/30"}`} onClick={() => setFilterPatec("all")}>
          <CardContent className="p-4 text-center">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center mx-auto mb-2">
              <Users className="h-4 w-4 text-primary" />
            </div>
            <p className="text-2xl font-bold">{stats.total}</p>
            <p className="text-xs text-muted-foreground">Total Produtores</p>
          </CardContent>
        </Card>
        {sortedPatecs.map((p) => {
          const visual = getPatecVisual(p);
          const Icon = visual.icon;
          const count = countsById[p.id] || 0;
          const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
          return (
            <Card
              key={p.id}
              className={cn(
                "cursor-pointer transition-all hover:shadow-md",
                filterPatec === p.id ? "ring-2 ring-primary/30 border-primary/50" : "hover:border-primary/30",
                !p.is_active && "opacity-60"
              )}
              onClick={() => setFilterPatec(p.id)}
            >
              <CardContent className="p-4 text-center">
                <div className={`h-8 w-8 rounded-lg bg-gradient-to-br ${visual.gradient} flex items-center justify-center mx-auto mb-2`}>
                  <Icon className="h-4 w-4 text-white" />
                </div>
                <p className="text-2xl font-bold">{count}</p>
                <p className="text-xs text-muted-foreground truncate" title={`${p.code} — ${p.cultures || p.name}`}>{p.code}</p>
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className={`h-full rounded-full bg-gradient-to-r ${visual.gradient}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[10px] text-muted-foreground truncate">{pct}% • {p.cultures || p.name}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
        <Card className={`cursor-pointer transition-all hover:shadow-md ${filterPatec === "none" ? "ring-2 ring-destructive/30 border-destructive/50" : "hover:border-destructive/30"}`} onClick={() => setFilterPatec("none")}>
          <CardContent className="p-4 text-center">
            <div className="h-8 w-8 rounded-lg bg-destructive/10 flex items-center justify-center mx-auto mb-2">
              <AlertCircle className="h-4 w-4 text-destructive" />
            </div>
            <p className="text-2xl font-bold text-destructive">{stats.semPatec}</p>
            <p className="text-xs text-muted-foreground">Sem PATEC</p>
          </CardContent>
        </Card>
      </div>

      {/* Validação de equilíbrio (ideal = 100/N por pacote) */}
      {(() => {
        const activePatecs = sortedPatecs.filter((p) => p.is_active);
        const N = activePatecs.length;
        if (N === 0 || (stats.assigned === 0 && stats.semPatec === 0)) return null;
        const ideal = 100 / N;
        const fmt = (v: number) => v.toFixed(1).replace(".", ",") + "%";
        const pcts = activePatecs.map((p) => {
          const c = countsById[p.id] || 0;
          return { p, count: c, pct: stats.assigned > 0 ? (c / stats.assigned) * 100 : 0 };
        });
        const maxDev = stats.assigned > 0 ? Math.max(...pcts.map((x) => Math.abs(x.pct - ideal))) : 0;
        const balanced = stats.assigned > 0 && maxDev <= 2;
        const semPct = stats.total > 0 ? (stats.semPatec / stats.total) * 100 : 0;
        return (
          <Card className={balanced ? "border-success/40 bg-success/5" : "border-warning/40 bg-warning/5"}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  {balanced ? <Check className="h-5 w-5 text-success" /> : <AlertCircle className="h-5 w-5 text-warning" />}
                  <div>
                    <p className="text-sm font-semibold">
                      {balanced ? `Distribuição equilibrada entre ${N} pacotes` : "Distribuição desequilibrada"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Ideal: {fmt(ideal)} por pacote · desvio máximo {fmt(maxDev)} {balanced ? "(≤ 2pp)" : "(> 2pp)"}
                    </p>
                  </div>
                </div>
                {canManage && canAssign && stats.semPatec > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => {
                      if (patecsForSeason.length === 0) {
                        toast.error("Não existem PATECs disponíveis para o período seleccionado. Seleccione um período com pacotes vinculados.");
                        return;
                      }
                      setRandomConfirmOpen(true);
                    }}
                    disabled={saving}
                  >
                    <Shuffle className="h-3.5 w-3.5 mr-1.5" />
                    Distribuir aleatoriamente
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs flex-wrap">
                {pcts.map(({ p, count, pct }) => (
                  <Badge key={p.id} variant="outline" className="font-normal">
                    {p.code}: <strong className="ml-1">{count}</strong> · {fmt(pct)}
                  </Badge>
                ))}
                <Badge variant={stats.semPatec === 0 ? "outline" : "destructive"} className="font-normal">
                  Sem PATEC: <strong className="ml-1">{stats.semPatec}</strong> · {fmt(semPct)}
                </Badge>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Gráfico de distribuição PATEC (todos os pacotes + Sem PATEC) */}
      {stats.total > 0 && (() => {
        const chartData = [
          ...sortedPatecs.map((p) => ({
            name: p.code.replace("PATEC-", "P"),
            fullName: p.code,
            value: countsById[p.id] || 0,
            fill: getPatecVisual(p).chartFill,
          })),
          { name: "Sem", fullName: "Sem PATEC", value: stats.semPatec, fill: "hsl(var(--destructive))" },
        ];
        return (
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-3">
              <BarChart className="h-4 w-4 text-primary" />
              Distribuição dos Pacotes
            </h2>
            <div className="rounded-xl border border-border bg-card p-4 md:p-6 shadow-[var(--shadow-card)]">
              <ResponsiveContainer width="100%" height={280}>
                <RechartsBarChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip
                    formatter={(v: number) => [v.toLocaleString("pt-AO"), "Agricultores"]}
                    labelFormatter={(_, payload) => (payload?.[0]?.payload as { fullName?: string } | undefined)?.fullName ?? ""}
                    contentStyle={{ borderRadius: "8px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                    labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </RechartsBarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      })()}

      {/* Composição — lista compacta */}
      <div>
        <h2 className="text-sm font-semibold flex items-center gap-2 mb-3">
          <TreeDeciduous className="h-4 w-4 text-primary" aria-hidden="true" />
          Composição dos Pacotes
        </h2>
        <Card>
          <div className="p-3 pb-0">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Pesquisar PATEC..."
                value={compositionSearch}
                onChange={(e) => setCompositionSearch(e.target.value)}
                className="pl-9 h-8 text-sm"
                aria-label="Pesquisar PATEC na composição"
              />
            </div>
          </div>
          {patecsLoading ? (
            <div className="px-4 py-6">
              <LoadingState variant="spinner" label="A carregar pacotes..." />
            </div>
          ) : patecsError ? (
            <div className="px-4 py-6">
              <ErrorState title="Erro ao carregar composição" description={patecsError} onRetry={refetchPatecs} />
            </div>
          ) : (
            <ul className="divide-y" role="list">
              {(() => {
                const term = compositionSearch.toLowerCase().trim();
                const list = [...sortedPatecs]
                  .sort((a, b) => (a.is_active === b.is_active ? 0 : a.is_active ? -1 : 1))
                  .filter((p) => !term ||
                    p.code.toLowerCase().includes(term) ||
                    p.name.toLowerCase().includes(term) ||
                    (p.cultures || "").toLowerCase().includes(term));
                if (list.length === 0) {
                  return (
                    <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                      {term ? "Nenhum pacote corresponde à pesquisa." : "Sem pacotes disponíveis."}
                    </li>
                  );
                }
                return list.map((p) => {
                  const visual = getPatecVisual(p);
                  const Icon = visual.icon;
                  return (
                    <li key={p.id} className={cn("flex items-center gap-3 px-4 py-2.5", !p.is_active && "opacity-60 bg-muted/30")}>
                      <div className={`h-8 w-8 rounded-lg bg-gradient-to-br ${visual.gradient} flex items-center justify-center shrink-0`} aria-hidden="true">
                        <Icon className="h-4 w-4 text-white" aria-hidden="true" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold leading-tight truncate">
                          {p.code}
                          <span className="text-muted-foreground font-normal">{" — "}{p.cultures || p.name}</span>
                          {!p.is_active && <span className="ml-2 text-[10px] uppercase tracking-wider text-muted-foreground">(inativo)</span>}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {p.items_count} {p.items_count === 1 ? "item" : "itens"}
                      </Badge>
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setComposingPatec(p)} aria-label={`Ver detalhes da composição do ${p.code}`}>
                        <Eye className="h-3 w-3 mr-1" aria-hidden="true" /> Detalhes
                      </Button>
                    </li>
                  );
                });
              })()}
            </ul>
          )}
        </Card>
      </div>

      {/* Filtros + barra de acções em lote */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-primary" />
          Lista de Produtores
          <Badge variant="outline" className="text-[10px] font-normal ml-1">{meta.total} resultado{meta.total !== 1 ? "s" : ""}</Badge>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Pesquisar por nome ou código..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={filterProvince} onValueChange={(v) => { setFilterProvince(v); setSelected(new Map()); }}>
            <SelectTrigger className="w-[200px]">
              <MapPin className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Todas as províncias" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as províncias</SelectItem>
              {provinces.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {seasons.length > 0 && (
            <Select value={selectedSeasonId} onValueChange={setSelectedSeasonId}>
              <SelectTrigger className="w-[220px]">
                <CalendarDays className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Período agrícola" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os períodos</SelectItem>
                {seasons.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={filterPatec} onValueChange={setFilterPatec}>
            <SelectTrigger className="w-[200px]">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Filtrar PATEC" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Produtores</SelectItem>
              {sortedPatecs.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.code} — {p.cultures || p.name}{!p.is_active ? " (inativo)" : ""}
                </SelectItem>
              ))}
              <SelectItem value="none">⚠️ Sem PATEC</SelectItem>
            </SelectContent>
          </Select>
          {canAssign && (
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={() => { setRegionDialogOpen(true); setRegionScope("provincia"); setRegionValues([]); setRegionPatecId(""); }}
            >
              <MapPin className="h-4 w-4 mr-1" /> Atribuir por região
            </Button>
          )}
        </div>

        {canAssign && selected.size > 0 && (
          <div className="flex items-center gap-3 bg-primary/5 border border-primary/20 rounded-lg px-4 py-2.5 animate-in fade-in slide-in-from-top-2">
            <CheckSquare className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">
              {selected.size} produtor{selected.size > 1 ? "es" : ""} seleccionado{selected.size > 1 ? "s" : ""}
            </span>
            <div className="flex-1" />
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setSelected(new Map())}>
              <X className="h-3 w-3 mr-1" /> Limpar
            </Button>
            <Button size="sm" className="h-8 text-xs" onClick={() => { setBulkDialogOpen(true); setBulkPatecId(""); }}>
              <Package className="h-3 w-3 mr-1" /> Atribuir PATEC em lote
            </Button>
          </div>
        )}
      </div>

      {/* Tabela */}
      {loadError ? (
        <Card><CardContent className="p-0"><ErrorState description={loadError} onRetry={reload} /></CardContent></Card>
      ) : (
      <Card>
        <CardContent className="p-0">
          {/* Desktop */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  {canAssign && (
                    <TableHead className="w-10">
                      <Checkbox checked={isPageSelected} onCheckedChange={togglePage} aria-label="Seleccionar todos os desta página" />
                    </TableHead>
                  )}
                  <TableHead>Código</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Província</TableHead>
                  <TableHead>Escola</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>PATEC</TableHead>
                  {canAssign && <TableHead className="text-right">Acções</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRowsSkeleton rows={6} cols={8} />
                ) : farmers.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="p-0"><EmptyState size="sm" icon={Users} /></TableCell></TableRow>
                ) : farmers.map((f) => (
                  <TableRow key={f.id} className={selected.has(f.id) ? "bg-primary/5" : ""}>
                    {canAssign && (
                      <TableCell>
                        <Checkbox checked={selected.has(f.id)} onCheckedChange={() => toggleSelect(f)} aria-label={`Seleccionar ${f.full_name}`} />
                      </TableCell>
                    )}
                    <TableCell className="font-mono text-xs">{f.code}</TableCell>
                    <TableCell className="font-medium">
                      <Link to={`/agricultores/${f.code}`} className="text-primary hover:underline">{f.full_name}</Link>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{f.municipality?.province?.name || "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{f.eca?.name || "—"}</TableCell>
                    <TableCell>
                      <Badge variant={f.status === "Ativo" ? "default" : "secondary"} className="text-[10px]">{f.status}</Badge>
                    </TableCell>
                    <TableCell>
                      {renderPatecBadges(f, <span className="text-xs text-destructive font-medium">Não atribuído</span>)}
                    </TableCell>
                    {canAssign && (
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => openEdit(f)}>
                          <Edit2 className="h-3 w-3 mr-1" /> Pacotes
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile */}
          <div className="md:hidden divide-y divide-border">
            {loading ? (
              <CardListSkeleton count={5} />
            ) : farmers.length === 0 ? (
              <EmptyState size="sm" icon={Users} />
            ) : farmers.map((f) => (
              <div key={f.id} className={`p-3 space-y-1.5 ${selected.has(f.id) ? "bg-primary/5" : ""}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {canAssign && <Checkbox checked={selected.has(f.id)} onCheckedChange={() => toggleSelect(f)} />}
                    <Link to={`/agricultores/${f.code}`} className="text-sm font-medium text-primary hover:underline">{f.full_name}</Link>
                  </div>
                  {renderPatecBadges(f, <span className="text-[10px] text-destructive font-medium">Sem PATEC</span>, "justify-end")}
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-mono">{f.code}</span>
                  <span>{f.municipality?.province?.name || "—"} • {f.eca?.name || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <Badge variant={f.status === "Ativo" ? "default" : "secondary"} className="text-[10px]">{f.status}</Badge>
                  {canAssign && (
                    <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2" onClick={() => openEdit(f)}>
                      <Edit2 className="h-3 w-3 mr-1" /> Pacotes
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Paginação */}
          {meta.last_page > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t">
              <p className="text-xs text-muted-foreground">{meta.total} produtores • Página {page}/{meta.last_page}</p>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <Button variant="outline" size="sm" disabled={page >= meta.last_page || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {/* Pacotes de um agricultor (multi-PATEC) */}
      <Dialog open={!!editFarmer} onOpenChange={(o) => !o && setEditFarmer(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Pacotes PATEC — {editFarmer?.full_name}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              Código: <span className="font-mono font-semibold">{editFarmer?.code}</span>
            </p>
            {seasons.length > 0 && (
              <div className="text-xs text-muted-foreground">
                Período: <span className="font-medium text-foreground">{seasonId ? seasonName : "Todos"}</span>
              </div>
            )}
            <div className="text-xs text-muted-foreground">
              Marque os pacotes que este agricultor deve receber. Pode atribuir <strong>mais do que um PATEC</strong>.
              {editPatecIds.size > 0 && (
                <span className="ml-1">Seleccionados: <strong className="text-foreground">{editPatecIds.size}</strong></span>
              )}
            </div>
            <div className="border rounded-lg divide-y max-h-[55vh] overflow-y-auto">
              {patecsForSeason.length === 0 ? (
                <div className="px-3 py-4 text-xs text-muted-foreground">
                  Nenhum pacote vinculado a este período. Vá ao separador <strong>Pacotes</strong> para vincular.
                </div>
              ) : patecsForSeason.map((p) => {
                const checked = editPatecIds.has(p.id);
                return (
                  <label key={p.id} className={`flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/40 ${checked ? "bg-primary/5" : ""}`}>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => {
                        setEditPatecIds((prev) => {
                          const next = new Set(prev);
                          if (v) next.add(p.id); else next.delete(p.id);
                          return next;
                        });
                      }}
                      className="mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className={`text-[10px] ${getPatecVisual(p).color}`}>{p.code}</Badge>
                        <span className="text-sm font-medium">{p.cultures || p.name}</span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[11px] shrink-0"
                      onClick={(e) => { e.preventDefault(); setComposingPatec(p); }}
                    >
                      <Eye className="h-3 w-3 mr-1" /> Composição
                    </Button>
                  </label>
                );
              })}
            </div>
            {(() => {
              // Pacotes que o agricultor tem mas não aparecem acima (inactivos ou de outro período): mantêm-se.
              const hidden = (editFarmer?.patecs ?? []).filter((p) => !patecsForSeason.some((x) => x.id === p.id) && editPatecIds.has(p.id));
              if (hidden.length === 0) return null;
              return (
                <p className="text-xs text-muted-foreground">
                  Mantém também: {hidden.map((p) => p.code).join(", ")} (fora deste período ou inactivo).
                </p>
              );
            })()}
          </div>
          <DialogFooter className="border-t pt-3">
            <Button variant="outline" onClick={() => setEditFarmer(null)}>Cancelar</Button>
            <Button onClick={handleSavePatec} disabled={saving}>{saving ? "Guardando..." : "Guardar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Atribuição em lote */}
      <Dialog open={bulkDialogOpen} onOpenChange={(o) => !o && setBulkDialogOpen(false)}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Atribuir PATEC em Lote</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              Vai atribuir o mesmo PATEC a <span className="font-bold text-foreground">{selected.size}</span> produtor{selected.size > 1 ? "es" : ""} seleccionado{selected.size > 1 ? "s" : ""}:
            </p>
            <div className="max-h-48 overflow-y-auto border rounded-lg p-2 text-xs space-y-1 bg-muted/20">
              {selectedList.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2">
                  <span><span className="font-mono text-muted-foreground">{f.code}</span> — {f.full_name}</span>
                  <div className="flex gap-1 flex-wrap justify-end">
                    {f.patecIds.map((id) => <Badge key={id} variant="outline" className="text-[9px]">{patecById.get(id)?.code ?? "—"}</Badge>)}
                  </div>
                </div>
              ))}
            </div>
            <Select value={bulkPatecId} onValueChange={setBulkPatecId}>
              <SelectTrigger><SelectValue placeholder="Seleccionar PATEC para todos" /></SelectTrigger>
              <SelectContent>
                {patecsForSeason.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-muted-foreground">Nenhum pacote vinculado a este período.</div>
                ) : patecsForSeason.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.code} — {p.cultures || p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="border-t pt-3">
            <Button variant="outline" onClick={() => setBulkDialogOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={() => setBulkConfirmOpen(true)} disabled={saving || !bulkPatecId}>
              {saving ? (<><Loader2 className="w-4 h-4 mr-1 animate-spin" />A atribuir...</>) : `Atribuir a ${selected.size} produtor${selected.size > 1 ? "es" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={bulkConfirmOpen} onOpenChange={setBulkConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar atribuição em lote</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                {(() => {
                  const p = patecById.get(bulkPatecId);
                  return (
                    <>
                      <p>Tem a certeza que deseja atribuir o seguinte pacote a <strong className="text-foreground">{selected.size}</strong> produtor(es)?</p>
                      <div className="border rounded-lg p-3 bg-muted/30 space-y-1">
                        <p className="font-semibold text-foreground">{p?.code || "—"}</p>
                        {p?.name && <p className="text-muted-foreground">{p.name}</p>}
                        {p?.cultures && <p className="text-xs text-muted-foreground"><span className="font-medium">Culturas:</span> {p.cultures}</p>}
                      </div>
                    </>
                  );
                })()}
                <ul className="list-disc list-inside space-y-0.5">
                  {selected.size - bulkAlreadyHas > 0 && <li><strong>{selected.size - bulkAlreadyHas}</strong> receberão este pacote pela primeira vez</li>}
                  {bulkAlreadyHas > 0 && <li><strong>{bulkAlreadyHas}</strong> já têm este pacote (sem alteração — multi-PATEC permite acumular outros)</li>}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleBulkSave(); }} disabled={saving}>
              {saving ? "Guardando..." : "Confirmar Atribuição"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Atribuição por região */}
      <Dialog open={regionDialogOpen} onOpenChange={(o) => { if (!o) setRegionDialogOpen(false); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Atribuir PATEC por região</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              Atribua o mesmo PATEC a todos os produtores (do seu âmbito) de uma ou mais Províncias, Municípios ou Escolas de Campo (ECA).
              Quem já tem o pacote fica igual.
            </p>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">Âmbito geográfico</label>
              <Select value={regionScope} onValueChange={(v) => { setRegionScope(v as RegionScope); setRegionValues([]); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="provincia">Por Província</SelectItem>
                  <SelectItem value="municipio">Por Município</SelectItem>
                  <SelectItem value="escola">Por Escola de Campo (ECA)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">Seleccionar {regionLabel.toLowerCase()}</label>
              {regionCountsLoading ? (
                <p className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> A contar produtores por região...</p>
              ) : regionOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Sem dados disponíveis.</p>
              ) : selectableRegions.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Não há produtores no seu âmbito em nenhuma {regionScope === "escola" ? "escola" : regionScope === "municipio" ? "município" : "província"}.</p>
              ) : (() => {
                const allSelected = selectableRegions.every((o) => regionValues.includes(o.id));
                return (
                  <div className="border rounded-lg max-h-64 overflow-y-auto divide-y">
                    <div className="flex items-center gap-2 p-2 bg-muted/30 sticky top-0">
                      <Checkbox checked={allSelected} onCheckedChange={() => setRegionValues(allSelected ? [] : selectableRegions.map((o) => o.id))} aria-label="Seleccionar todos" />
                      <span className="text-xs font-medium">Seleccionar todos com produtores ({selectableRegions.length})</span>
                    </div>
                    {regionOptions.map((opt) => {
                      const empty = opt.count === 0;
                      return (
                        <label
                          key={opt.id}
                          className={cn("flex items-center gap-2 p-2 text-sm", empty ? "opacity-50 cursor-not-allowed" : "hover:bg-muted/40 cursor-pointer")}
                          title={empty ? "Sem produtores no seu âmbito" : undefined}
                        >
                          <Checkbox
                            checked={regionValues.includes(opt.id)}
                            disabled={empty}
                            onCheckedChange={() => setRegionValues((prev) => prev.includes(opt.id) ? prev.filter((x) => x !== opt.id) : [...prev, opt.id])}
                            aria-label={opt.name}
                          />
                          <span className="flex-1">{opt.name}</span>
                          {opt.hint && <span className="text-[10px] text-muted-foreground">{opt.hint}</span>}
                          {opt.count !== null && (
                            <span className="text-xs tabular-nums text-muted-foreground min-w-16 text-right whitespace-nowrap">
                              {empty ? "sem produtores" : opt.count.toLocaleString("pt-AO")}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">PATEC a atribuir</label>
              <Select value={regionPatecId} onValueChange={setRegionPatecId}>
                <SelectTrigger><SelectValue placeholder="Seleccionar PATEC" /></SelectTrigger>
                <SelectContent>
                  {patecsForSeason.length === 0 ? (
                    <div className="px-2 py-3 text-xs text-muted-foreground">Nenhum pacote vinculado a este período.</div>
                  ) : patecsForSeason.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.code} — {p.cultures || p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="border-t pt-3">
            <Button variant="outline" onClick={() => setRegionDialogOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={() => setRegionConfirmOpen(true)} disabled={saving || !regionPatecId || regionValues.length === 0 || regionFarmers === 0}>
              {saving
                ? (<><Loader2 className="w-4 h-4 mr-1 animate-spin" />A atribuir...</>)
                : regionFarmers !== null
                  ? `Atribuir a ${regionFarmers.toLocaleString("pt-AO")} produtor(es)`
                  : `Atribuir a ${regionValues.length} ${regionLabel.toLowerCase()}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={regionConfirmOpen} onOpenChange={setRegionConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar atribuição por região</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  Vai atribuir <strong className="text-foreground">{patecById.get(regionPatecId)?.code || "—"}</strong> a todos os produtores de{" "}
                  <strong className="text-foreground">{regionValues.length}</strong> {regionLabel.toLowerCase()} seleccionada(s)
                  {regionFarmers !== null && <> (<strong className="text-foreground">{regionFarmers.toLocaleString("pt-AO")}</strong> produtor(es))</>}.
                </p>
                <p className="text-xs">Quem já tem o pacote fica igual.</p>
                <p className="text-xs">Esta acção pode ser revertida individualmente em cada produtor.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleRegionAssign(); }} disabled={saving}>
              {saving ? "A atribuir..." : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Relatório da atribuição */}
      <AlertDialog open={!!assignReport} onOpenChange={(o) => !o && setAssignReport(null)}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Check className="w-5 h-5 text-success" /> Atribuição concluída
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm">
                {assignReport && (
                  <>
                    <div className="border rounded-lg p-3 bg-muted/30 space-y-1 text-foreground">
                      <p><span className="text-muted-foreground">PATEC:</span> <strong>{assignReport.patecCode}</strong></p>
                      <p className="text-xs"><span className="text-muted-foreground">Âmbito:</span> {assignReport.scope}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="border rounded-lg p-2">
                        <div className="text-xl font-bold">{assignReport.matched}</div>
                        <div className="text-[10px] uppercase text-muted-foreground">Abrangidos</div>
                      </div>
                      <div className="border rounded-lg p-2 bg-success/10 border-success/30">
                        <div className="text-xl font-bold text-success">{assignReport.assigned}</div>
                        <div className="text-[10px] uppercase text-muted-foreground">Atribuídos</div>
                      </div>
                      <div className="border rounded-lg p-2">
                        <div className="text-xl font-bold">{assignReport.skipped}</div>
                        <div className="text-[10px] uppercase text-muted-foreground">Já tinham</div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setAssignReport(null)}>Fechar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PatecCompositionDialog
        open={composingPatec !== null}
        onOpenChange={(o) => !o && setComposingPatec(null)}
        patec={composingPatec}
        onMutated={refetchPatecs}
      />

      {/* Distribuição aleatória */}
      <AlertDialog open={randomConfirmOpen} onOpenChange={setRandomConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Shuffle className="h-5 w-5 text-primary" /> Distribuir aleatoriamente
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Vai distribuir aleatoriamente (equilibrado) <strong className="text-foreground">{stats.semPatec}</strong>{" "}
                  produtor(es) sem PATEC pelos <strong className="text-foreground">{patecsForSeason.length}</strong> PATEC(s) disponíveis para o período{" "}
                  <strong className="text-foreground">{seasonId ? seasonName : "(todos)"}</strong>
                  {provinceName ? <> em <strong className="text-foreground">{provinceName}</strong></> : null}.
                </p>
                <p className="text-xs text-muted-foreground">Os produtores que já têm PATEC atribuído não serão alterados.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleRandomReassign(); }} disabled={saving || stats.semPatec === 0}>
              {saving ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />A distribuir...</> : "Distribuir agora"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!randomReport} onOpenChange={(o) => !o && setRandomReport(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="h-5 w-5 text-success" /> Relatório de Distribuição
            </DialogTitle>
          </DialogHeader>
          {randomReport && (() => {
            const t = randomReport.total;
            const pct = (n: number) => (t > 0 ? ((n / t) * 100).toFixed(1).replace(".", ",") + "%" : "—");
            const counts = randomReport.distribution.map((d) => d.count);
            return (
              <div className="space-y-3 py-2 text-sm">
                <p className="text-muted-foreground">
                  Âmbito: <span className="font-medium text-foreground">{randomReport.province}</span>
                  {" · "}Período: <span className="font-medium text-foreground">{randomReport.season}</span>
                </p>
                <p><strong className="text-foreground">{t}</strong> produtor(es) distribuídos aleatoriamente de forma equilibrada.</p>
                <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                  {randomReport.distribution.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate"><span className="font-mono text-xs mr-1.5">{d.code}</span>{d.name}</span>
                      <Badge variant="outline" className="shrink-0">{d.count} · {pct(d.count)}</Badge>
                    </div>
                  ))}
                </div>
                {counts.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Diferença máxima entre pacotes: <strong className="text-foreground">{Math.max(...counts) - Math.min(...counts)}</strong> produtor(es) (ideal ≤ 1).
                  </p>
                )}
              </div>
            );
          })()}
          <DialogFooter>
            <Button onClick={() => setRandomReport(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Patec;
