import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Plus, Search, Wheat, Sprout, TrendingUp, Calendar, Eye, ChevronLeft, ChevronRight, Edit, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import StatCard from "@/components/StatCard";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@/integrations/api/client";
import { farmerProfileApi, productionsApi, PARCEL_CULTURES, PRODUCTION_STATUSES, type ProductionListItem } from "@/integrations/api/farmerProfile";
import type { ApiFarmer } from "@/integrations/api/farmers";
import { toast } from "@/hooks/use-toast";
import FarmerCombobox from "@/components/FarmerCombobox";
import { useDebouncedValue } from "@/hooks/useServerTable";

const PAGE_SIZE = 10;

const CULTURE_OPTIONS = PARCEL_CULTURES;
const STATUS_OPTIONS = PRODUCTION_STATUSES;

const Producao = () => {
  const [search, setSearch] = useState("");
  const [cultureFilter, setCultureFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  // Form state
  const [formFarmer, setFormFarmer] = useState("");
  const [formFarmerObj, setFormFarmerObj] = useState<ApiFarmer | null>(null);
  const [formParcel, setFormParcel] = useState("");
  const [formCulture, setFormCulture] = useState("");
  const [formPlanted, setFormPlanted] = useState("");
  const [formExpected, setFormExpected] = useState("");
  const [formEstimate, setFormEstimate] = useState("");
  const [formArea, setFormArea] = useState("");
  const [formNotes, setFormNotes] = useState("");

  // Edit dialog state
  const [editingProduction, setEditingProduction] = useState<ProductionListItem | null>(null);
  const [editCulture, setEditCulture] = useState("");
  const [editStatus, setEditStatus] = useState("Semeada");
  const [editPlanted, setEditPlanted] = useState("");
  const [editExpected, setEditExpected] = useState("");
  const [editEstimate, setEditEstimate] = useState("");
  const [editActual, setEditActual] = useState("");
  const [editArea, setEditArea] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const openEdit = (p: ProductionListItem) => {
    setEditingProduction(p);
    setEditCulture(p.culture || "");
    setEditStatus(p.status || "Semeada");
    setEditPlanted(p.planted_date ?? "");
    setEditExpected(p.expected_harvest ?? "");
    setEditEstimate(p.estimated_yield != null ? String(p.estimated_yield) : "");
    setEditActual(p.actual_yield != null ? String(p.actual_yield) : "");
    setEditArea(p.area != null ? String(p.area) : "");
  };

  const handleEditSubmit = async () => {
    if (!editingProduction || !editCulture) {
      toast({ title: "Selecione a cultura", variant: "destructive" });
      return;
    }
    setEditSaving(true);
    try {
      await farmerProfileApi.updateProduction(editingProduction.id, {
        culture: editCulture,
        status: editStatus,
        planted_date: editPlanted || null,
        expected_harvest: editExpected || null,
        estimated_yield: editEstimate || null,
        actual_yield: editActual || null,
        area: editArea || null,
      });
      toast({ title: "Produção actualizada com sucesso" });
      queryClient.invalidateQueries({ queryKey: ["farmer_production"] });
      setEditingProduction(null);
    } catch (err) {
      toast({ title: "Erro ao actualizar", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  };

  // Pesquisa, filtros, paginação, totais e gráfico são feitos pela API (/farmer-productions).
  const searchDebounced = useDebouncedValue(search.trim(), 300);
  const { data: productionPage, isLoading, isError, refetch } = useQuery({
    queryKey: ["farmer_production", searchDebounced, cultureFilter, statusFilter, page],
    queryFn: () => productionsApi.list({
      search: searchDebounced || undefined,
      culture: cultureFilter === "all" ? undefined : cultureFilter,
      status: statusFilter === "all" ? undefined : statusFilter,
      page,
      per_page: PAGE_SIZE,
    }),
    placeholderData: (prev) => prev,
  });

  useEffect(() => { setPage(1); }, [searchDebounced, cultureFilter, statusFilter]);

  const paginated = productionPage?.data ?? [];
  const totalCount = productionPage?.meta.total ?? 0;
  const totalPages = productionPage?.meta.last_page ?? 1;
  const summary = productionPage?.summary ?? { total: 0, harvested: 0, harvested_percent: 0, growing: 0, cultures: [], by_culture: [] };
  const cultures = summary.cultures;
  const chartData = summary.by_culture.map((c) => ({ name: c.culture, estimada: c.estimated, real: c.actual }));

  // Parcelas do produtor escolhido (com área livre e culturas ainda sem produção).
  const { data: farmerParcels = [] } = useQuery({
    queryKey: ["farmer_parcels_for_production", formFarmerObj?.id],
    queryFn: () => productionsApi.farmerParcels(formFarmerObj!.id),
    enabled: !!formFarmerObj,
  });
  const selectedParcel = farmerParcels.find((p) => p.id === formParcel);
  const formCultureOptions = selectedParcel ? selectedParcel.available_cultures : CULTURE_OPTIONS;

  const handleSubmit = async () => {
    if (!formFarmerObj) {
      toast({ title: "Selecione o produtor", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      // O código, a primeira fase e as regras da parcela ficam na API.
      await farmerProfileApi.createProduction(formFarmerObj.id, {
        parcel_id: formParcel || null,
        culture: formCulture,
        planted_date: formPlanted || null,
        expected_harvest: formExpected || null,
        estimated_yield: formEstimate || null,
        area: formArea || null,
        notes: formNotes || null,
      });
    } catch (err) {
      toast({ title: "Erro ao registar", description: getErrorMessage(err), variant: "destructive" });
      setSaving(false);
      return;
    }
    setSaving(false);
    toast({ title: "Produção registada com sucesso" });
    queryClient.invalidateQueries({ queryKey: ["farmer_production"] });
    queryClient.invalidateQueries({ queryKey: ["farmer_parcels_for_production"] });
    setDialogOpen(false);
    setFormFarmer(""); setFormFarmerObj(null); setFormParcel(""); setFormCulture(""); setFormPlanted(""); setFormExpected(""); setFormEstimate(""); setFormArea(""); setFormNotes("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Gestão da Produção</h1>
          <p className="text-muted-foreground text-sm mt-1">Acompanhamento do ciclo produtivo por cultura e parcela</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><Plus className="h-4 w-4" />Nova Produção</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-heading">Registar Produção</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Produtor</Label>
                <FarmerCombobox
                  value={formFarmer}
                  onChange={(code, farmer) => { setFormFarmer(code); setFormFarmerObj(farmer ?? null); setFormParcel(""); setFormCulture(""); }}
                  placeholder="Selecionar produtor activo"
                />
              </div>
              {formFarmerObj && farmerParcels.length > 0 && (
                <div className="space-y-2">
                  <Label>Parcela</Label>
                  <Select value={formParcel} onValueChange={(v) => { setFormParcel(v); setFormCulture(""); }}>
                    <SelectTrigger><SelectValue placeholder="Selecionar parcela" /></SelectTrigger>
                    <SelectContent>
                      {farmerParcels.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.parcel_code} — {p.cultures.join(", ")} · livre: {p.remaining_area} ha de {p.area} ha
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedParcel && selectedParcel.available_cultures.length === 0 && (
                    <p className="text-[11px] text-muted-foreground">Todas as culturas desta parcela já têm produção registada.</p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Cultura</Label>
                  <Select value={formCulture} onValueChange={setFormCulture} disabled={farmerParcels.length > 0 && !selectedParcel}>
                    <SelectTrigger><SelectValue placeholder={farmerParcels.length > 0 && !selectedParcel ? "Escolha a parcela" : "Selecionar"} /></SelectTrigger>
                    <SelectContent>
                      {formCultureOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Área (ha)</Label>
                  <Input placeholder={selectedParcel ? `Livre: ${selectedParcel.remaining_area}` : "0.0"} type="number" step="0.01" min="0" value={formArea} onChange={(e) => setFormArea(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Data de Plantio</Label>
                  <Input type="date" value={formPlanted} onChange={(e) => setFormPlanted(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Data Prevista Colheita</Label>
                  <Input type="date" value={formExpected} onChange={(e) => setFormExpected(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Produção Estimada (kg)</Label>
                <Input placeholder="0" type="number" min="0" step="any" value={formEstimate} onChange={(e) => setFormEstimate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Observações</Label>
                <Textarea rows={2} placeholder="Notas iniciais da produção…" value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
              </div>
              <Button onClick={handleSubmit} disabled={saving} className="gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Registar Produção
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={!!editingProduction} onOpenChange={(o) => !o && setEditingProduction(null)}>
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-heading">Editar Produção — {editingProduction?.production_code}</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Produtor</Label>
                <Input value={editingProduction?.farmer ? `${editingProduction.farmer.full_name} (${editingProduction.farmer.code})` : ""} disabled />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Cultura</Label>
                  <Select value={editCulture} onValueChange={setEditCulture}>
                    <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
                    <SelectContent>
                      {CULTURE_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Estado</Label>
                  <Select value={editStatus} onValueChange={setEditStatus}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Área (ha)</Label>
                  <Input placeholder="0.0" type="number" step="0.01" min="0" value={editArea} onChange={(e) => setEditArea(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Data de Plantio</Label>
                  <Input type="date" value={editPlanted} onChange={(e) => setEditPlanted(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Data Prevista Colheita</Label>
                  <Input type="date" value={editExpected} onChange={(e) => setEditExpected(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Produção Estimada (kg)</Label>
                  <Input placeholder="0" type="number" min="0" step="any" value={editEstimate} onChange={(e) => setEditEstimate(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Produção Real (kg)</Label>
                <Input placeholder="0" type="number" min="0" step="any" value={editActual} onChange={(e) => setEditActual(e.target.value)} />
              </div>
              <Button onClick={handleEditSubmit} disabled={editSaving} className="gap-2">
                {editSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar Alterações
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Registos" value={String(summary.total)} change="Registados no sistema" icon={Wheat} />
        <StatCard title="Colhidas" value={String(summary.harvested)} change={summary.total > 0 ? `${summary.harvested_percent}% concluídas` : "—"} changeType="positive" icon={Sprout} iconBg="hsl(var(--success) / 0.15)" />
        <StatCard title="Em Crescimento" value={String(summary.growing)} change="Monitorização activa" changeType="neutral" icon={TrendingUp} iconBg="hsl(var(--warning) / 0.15)" />
        <StatCard title="Culturas" value={String(cultures.length)} change="Tipos registados" changeType="positive" icon={Calendar} iconBg="hsl(var(--info) / 0.15)" />
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="p-6">
            <h2 className="font-heading font-semibold text-sm uppercase tracking-wider text-muted-foreground mb-6">
              Produção Estimada vs Real por Cultura (kg)
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="estimada" name="Estimada" fill="hsl(130, 55%, 30%)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="real" name="Real" fill="hsl(45, 95%, 55%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </motion.div>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Pesquisar por produtor, cultura..." className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={cultureFilter} onValueChange={setCultureFilter}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="Cultura" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {cultures.map((c: string) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {STATUS_OPTIONS.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Table */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
        {isError ? (
          <Card><ErrorState onRetry={() => refetch()} /></Card>
        ) : (
        <Card className="p-0 overflow-hidden">
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Código</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Produtor</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Cultura</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Área</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Plantio</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Est. (kg)</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Real (kg)</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Estado</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider"></th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-border">
                      {Array.from({ length: 9 }).map((_, j) => (
                        <td key={j} className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                      ))}
                    </tr>
                  ))
                ) : paginated.length === 0 ? (
                  <tr><td colSpan={9} className="px-6 py-12 text-center text-muted-foreground">Nenhum registo de produção encontrado</td></tr>
                ) : paginated.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-3 font-mono text-xs text-muted-foreground">{p.production_code}</td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium">{p.farmer?.full_name || "—"}</p>
                        <p className="text-xs text-muted-foreground">{p.farmer?.code} · {p.farmer?.province || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-medium px-2 py-1 rounded bg-accent text-accent-foreground">{p.culture}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{p.area != null ? `${p.area.toLocaleString("pt-AO")} ha` : "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{p.planted_date || "—"}</td>
                    <td className="px-4 py-3 text-right">{p.estimated_yield != null ? p.estimated_yield.toLocaleString("pt-AO") : "—"}</td>
                    <td className="px-4 py-3 text-right font-semibold">{p.actual_yield != null ? p.actual_yield.toLocaleString("pt-AO") : "—"}</td>
                    <td className="px-4 py-3">
                      <span className={
                        p.status === "Colhida" ? "badge-active" :
                        p.status === "Em Crescimento" ? "badge-pending" : "badge-suspended"
                      }>{p.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(p)} title="Editar produção">
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile card list */}
          <div className="md:hidden divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ))
            ) : paginated.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">Nenhum registo encontrado</div>
            ) : paginated.map((p) => (
              <div key={p.id} className="p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm truncate">{p.farmer?.full_name || "—"}</p>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className={`text-[10px] ${
                      p.status === "Colhida" ? "badge-active" :
                      p.status === "Em Crescimento" ? "badge-pending" : "badge-suspended"
                    }`}>{p.status}</span>
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => openEdit(p)} title="Editar produção">
                      <Edit className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
                  <span className="font-mono">{p.production_code}</span>
                  <span>•</span>
                  <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-accent text-accent-foreground">{p.culture}</span>
                  {p.area != null && <><span>•</span><span>{p.area} ha</span></>}
                </div>
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  {p.planted_date && <span>Plantio: {p.planted_date}</span>}
                  {p.estimated_yield != null && <span>Est: {p.estimated_yield} kg</span>}
                  {p.actual_yield != null && <span className="font-semibold text-foreground">Real: {p.actual_yield} kg</span>}
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 md:px-6 py-3 border-t border-border flex items-center justify-between text-xs md:text-sm text-muted-foreground">
            <span>{productionPage?.meta.from ?? 0}–{productionPage?.meta.to ?? 0} de {totalCount} registos</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-sm font-medium">{page} / {totalPages || 1}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </Card>
        )}
      </motion.div>
    </div>
  );
};

export default Producao;
