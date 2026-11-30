import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Plus, Search, MapPin, Maximize2, Eye, Layers, Map, ChevronLeft, ChevronRight, Crosshair, Edit, X } from "lucide-react";
import ParcelasMap from "@/components/ParcelasMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton, CardListSkeleton } from "@/components/ui/loading-skeletons";
import StatCard from "@/components/StatCard";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@/integrations/api/client";
import { farmersApi } from "@/integrations/api/farmers";
import { farmerProfileApi, parcelsApi, PARCEL_CULTURES, PARCEL_STATUSES, type ParcelListItem } from "@/integrations/api/farmerProfile";
import { toast } from "@/hooks/use-toast";

const PAGE_SIZE = 10;

const Parcelas = () => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();

  // Form state
  const [formFarmer, setFormFarmer] = useState("");
  const [formArea, setFormArea] = useState("");
  const [formCultures, setFormCultures] = useState<string[]>([]);
  const [formLat, setFormLat] = useState("");
  const [formLon, setFormLon] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  // Modal de "escolher no mapa" — antes fechava o diálogo de registo e
  // fazia scroll até ao mapa grande da página (activando um pickerMode que
  // nem sequer estava ligado ao <ParcelasMap>, i.e. nunca funcionava). Fica
  // agora num modal próprio, sem sair do fluxo de registo.
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lon: number } | null>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);

  // Edit dialog state
  const [editingParcel, setEditingParcel] = useState<ParcelListItem | null>(null);
  const [editArea, setEditArea] = useState("");
  const [editCultures, setEditCultures] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState("Pendente");
  const [editSaving, setEditSaving] = useState(false);

  const STATUS_OPTIONS = PARCEL_STATUSES;

  const openEdit = (p: ParcelListItem) => {
    setEditingParcel(p);
    setEditArea(String(p.area));
    setEditCultures(p.cultures);
    setEditStatus(p.status || "Pendente");
  };

  const toggleEditCulture = (c: string) => {
    setEditCultures((prev) => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]);
  };

  const handleEditSubmit = async () => {
    if (!editingParcel) return;
    if (editCultures.length === 0) {
      toast({ title: "Selecione pelo menos uma cultura", variant: "destructive" });
      return;
    }
    setEditSaving(true);
    try {
      await farmerProfileApi.updateParcel(editingParcel.id, {
        cultures: editCultures,
        area: editArea,
        status: editStatus,
      });
      toast({ title: "Parcela actualizada com sucesso" });
      queryClient.invalidateQueries({ queryKey: ["farmer_parcels"] });
      setEditingParcel(null);
    } catch (err) {
      toast({ title: "Erro ao actualizar", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  };

  const CULTURE_OPTIONS = PARCEL_CULTURES;

  const toggleCulture = (c: string) => {
    setFormCultures((prev) => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: "Geolocalização indisponível", description: "O dispositivo não suporta esta funcionalidade.", variant: "destructive" });
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormLat(pos.coords.latitude.toFixed(6));
        setFormLon(pos.coords.longitude.toFixed(6));
        setGeoLoading(false);
        toast({ title: "Localização capturada", description: `Precisão: ±${Math.round(pos.coords.accuracy)} m` });
      },
      (err) => {
        setGeoLoading(false);
        toast({ title: "Erro ao obter localização", description: err.message, variant: "destructive" });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePickOnMap = () => {
    const existingLat = parseFloat(formLat);
    const existingLon = parseFloat(formLon);
    setPickedCoords(
      !Number.isNaN(existingLat) && !Number.isNaN(existingLon) ? { lat: existingLat, lon: existingLon } : null
    );
    setMapPickerOpen(true);
  };

  const handleMapPick = (lat: number, lon: number) => {
    setPickedCoords({ lat, lon });
  };

  const handleConfirmMapPick = () => {
    if (!pickedCoords) return;
    setFormLat(pickedCoords.lat.toFixed(6));
    setFormLon(pickedCoords.lon.toFixed(6));
    setMapPickerOpen(false);
    toast({ title: "Localização selecionada", description: `${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lon.toFixed(5)}` });
  };

  const handleFocusOnMap = () => {
    const lat = parseFloat(formLat);
    const lon = parseFloat(formLon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      toast({ title: "Coordenadas inválidas", description: "Introduza latitude e longitude válidas.", variant: "destructive" });
      return;
    }
    setShowMap(true);
    setFocusCoords({ lat, lon, zoom: 16 });
    setDialogOpen(false);
    setTimeout(() => {
      mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  };


  // Pesquisa, filtro, paginação e totais são feitos pela API (/farmer-parcels).
  const [searchDebounced, setSearchDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data: parcelPage, isLoading, isError, refetch } = useQuery({
    queryKey: ["farmer_parcels", searchDebounced, statusFilter, page],
    queryFn: () => parcelsApi.list({
      search: searchDebounced || undefined,
      status: statusFilter === "all" ? undefined : statusFilter,
      page,
      per_page: PAGE_SIZE,
    }),
    placeholderData: (prev) => prev,
  });
  const paginated = parcelPage?.data ?? [];
  const totalCount = parcelPage?.meta.total ?? 0;
  const totalPages = parcelPage?.meta.last_page ?? 1;
  const summary = parcelPage?.summary ?? { total: 0, total_area: 0, verified: 0, cultures: 0 };

  const { data: mapParcels = [] } = useQuery({
    queryKey: ["farmer_parcels", "map"],
    queryFn: () => parcelsApi.map(),
  });

  // Produtores para o formulário: todos os registados com estado "Ativo",
  // ordenados por nome (a API filtra pelo acesso do utilizador).
  const [farmerSearch, setFarmerSearch] = useState("");
  const [farmerSearchDebounced, setFarmerSearchDebounced] = useState("");
  const [farmerListOpen, setFarmerListOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFarmerSearchDebounced(farmerSearch), 300);
    return () => clearTimeout(t);
  }, [farmerSearch]);

  const { data: farmersPage } = useQuery({
    queryKey: ["farmers_list_select", farmerSearchDebounced],
    queryFn: () => farmersApi.list({ status: "Ativo", search: farmerSearchDebounced.trim() || undefined, per_page: 100 }),
    enabled: dialogOpen,
  });
  const farmersList = farmersPage?.data ?? [];
  const farmersTotal = farmersPage?.meta.total ?? 0;

  useEffect(() => { setPage(1); }, [searchDebounced, statusFilter]);

  // Map data
  const mapData = mapParcels.map((p) => ({
    id: p.parcel_code,
    farmer: p.farmer?.full_name || "—",
    farmerId: p.farmer?.code ?? "",
    province: p.farmer?.province || "",
    municipality: p.farmer?.municipality || "",
    village: "",
    area: `${p.area} ha`,
    culture: p.cultures[0] ?? "",
    cultures: p.cultures,
    lat: String(p.lat),
    lon: String(p.lon),
    status: p.status,
    season: "",
  }));

  const handleSubmit = async () => {
    if (!formFarmer || !formArea || formCultures.length === 0) {
      toast({ title: "Preencha todos os campos obrigatórios", description: "Produtor, área e pelo menos uma cultura.", variant: "destructive" });
      return;
    }
    try {
      // O código da parcela é gerado pela API.
      await farmerProfileApi.createParcel(formFarmer, {
        area: formArea,
        cultures: formCultures,
        lat: formLat || null,
        lon: formLon || null,
      });
    } catch (err) {
      toast({ title: "Erro ao registar", description: getErrorMessage(err), variant: "destructive" }); return;
    }
    toast({ title: "Parcela registada com sucesso" });
    queryClient.invalidateQueries({ queryKey: ["farmer_parcels"] });
    setDialogOpen(false);
    setFormFarmer(""); setFarmerSearch(""); setFarmerListOpen(false); setFormArea(""); setFormCultures([]); setFormLat(""); setFormLon(""); setFormNotes("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Parcelas de Terreno</h1>
          <p className="text-muted-foreground text-sm mt-1">Georreferenciamento e gestão de parcelas agrícolas</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2"><Plus className="h-4 w-4" />Nova Parcela</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-heading">Registar Parcela</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Produtor</Label>
                <Input
                  placeholder="Escolher produtor activo (pesquisar por nome, código, BI ou telefone)…"
                  value={farmerSearch}
                  onFocus={() => setFarmerListOpen(true)}
                  onChange={(e) => { setFarmerSearch(e.target.value); setFormFarmer(""); setFarmerListOpen(true); }}
                />
                {farmerListOpen && !formFarmer && (
                  <div className="border border-border rounded-md max-h-56 overflow-y-auto bg-popover shadow-sm">
                    {farmersList.length === 0 ? (
                      <p className="px-3 py-2 text-sm text-muted-foreground">Nenhum produtor activo encontrado</p>
                    ) : farmersList.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors"
                        onClick={() => { setFormFarmer(f.id); setFarmerSearch(`${f.full_name} (${f.code})`); setFarmerListOpen(false); }}
                      >
                        <span className="font-medium">{f.full_name}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{f.code}</span>
                        {f.municipality && <span className="ml-2 text-xs text-muted-foreground">· {f.municipality.name}</span>}
                      </button>
                    ))}
                    {farmersTotal > farmersList.length && (
                      <p className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border">
                        A mostrar {farmersList.length} de {farmersTotal} produtores activos — pesquise para refinar.
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label>Área (hectares)</Label>
                <Input placeholder="0.0" type="number" step="0.1" value={formArea} onChange={(e) => setFormArea(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Culturas <span className="text-muted-foreground text-xs">(uma ou várias)</span></Label>
                <div className="flex flex-wrap gap-1.5">
                  {CULTURE_OPTIONS.map((c) => {
                    const active = formCultures.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleCulture(c)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-foreground border-border hover:bg-muted"
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2 rounded-lg border border-border p-3 bg-muted/30">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Localização GPS</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={handleUseMyLocation} disabled={geoLoading} className="gap-1.5">
                    <Crosshair className="h-3.5 w-3.5" />
                    {geoLoading ? "A obter..." : "Minha localização"}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handlePickOnMap} className="gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    Escolher no mapa
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Latitude" value={formLat} onChange={(e) => setFormLat(e.target.value)} className="text-xs" />
                  <Input placeholder="Longitude" value={formLon} onChange={(e) => setFormLon(e.target.value)} className="text-xs" />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 w-full"
                  onClick={handleFocusOnMap}
                  disabled={!formLat || !formLon}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Pré-visualizar no mapa
                </Button>
              </div>
              <div className="space-y-2">
                <Label>Observações</Label>
                <Textarea placeholder="Informações adicionais..." rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
              </div>
              <Button onClick={handleSubmit}>Registar Parcela</Button>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog open={mapPickerOpen} onOpenChange={setMapPickerOpen}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle className="font-heading flex items-center gap-2"><Map className="h-4 w-4" /> Escolher localização no mapa</DialogTitle>
            </DialogHeader>
            <p className="text-xs text-muted-foreground -mt-2">Toque no mapa para marcar onde fica a parcela. Pode tocar quantas vezes quiser antes de confirmar.</p>
            <ParcelasMap parcelas={mapData} pickerMode onPick={handleMapPick} />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {pickedCoords ? `Selecionado: ${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lon.toFixed(5)}` : "Nenhuma localização escolhida ainda."}
              </p>
              <div className="flex gap-2 flex-shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setMapPickerOpen(false)}>Cancelar</Button>
                <Button type="button" size="sm" onClick={handleConfirmMapPick} disabled={!pickedCoords}>Confirmar localização</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog open={!!editingParcel} onOpenChange={(o) => !o && setEditingParcel(null)}>
          <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-heading">Editar Parcela — {editingParcel?.parcel_code}</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Culturas <span className="text-muted-foreground text-xs">(uma ou várias)</span></Label>
                <div className="flex flex-wrap gap-1.5">
                  {CULTURE_OPTIONS.map((c) => {
                    const active = editCultures.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleEditCulture(c)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-foreground border-border hover:bg-muted"
                        }`}
                      >
                        {active && <X className="inline h-3 w-3 mr-1" />}
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Área (hectares)</Label>
                <Input placeholder="0.0" value={editArea} onChange={(e) => setEditArea(e.target.value)} />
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
              <Button onClick={handleEditSubmit} disabled={editSaving}>
                {editSaving ? "A guardar..." : "Guardar Alterações"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>


      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Parcelas" value={String(summary.total)} change="Registadas no sistema" icon={Layers} />
        <StatCard title="Área Total" value={`${summary.total_area.toLocaleString("pt-AO")} ha`} change="Hectares georreferenciados" changeType="positive" icon={Maximize2} iconBg="hsl(var(--success) / 0.15)" />
        <StatCard title="Verificadas" value={String(summary.verified)} change={summary.total > 0 ? `${Math.round(summary.verified / summary.total * 100)}% do total` : "—"} changeType="positive" icon={MapPin} iconBg="hsl(var(--info) / 0.15)" />
        <StatCard title="Culturas" value={String(summary.cultures)} change="Tipos de cultura" changeType="neutral" icon={Layers} iconBg="hsl(var(--warning) / 0.15)" />
      </div>

      {/* Map */}
      <div ref={mapSectionRef} className="space-y-3 scroll-mt-20">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2"><Map className="h-4 w-4" /> Mapa de Parcelas</h2>
          <Button variant="outline" size="sm" onClick={() => setShowMap(!showMap)}>{showMap ? "Ocultar Mapa" : "Mostrar Mapa"}</Button>
        </div>
        {showMap && <ParcelasMap parcelas={mapData} focusCoords={focusCoords} />}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Pesquisar por produtor, cultura..." className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="Verificada">Verificada</SelectItem>
              <SelectItem value="Pendente">Pendente</SelectItem>
              <SelectItem value="Rejeitada">Rejeitada</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Table */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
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
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Coordenadas</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Estado</th>
                  <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Acções</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <TableRowsSkeleton rows={6} cols={7} />
                ) : paginated.length === 0 ? (
                  <tr><td colSpan={7} className="p-0"><EmptyState size="sm" icon={MapPin} /></td></tr>
                ) : paginated.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-3 font-mono text-xs text-muted-foreground">{p.parcel_code}</td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium">{p.farmer?.full_name || "—"}</p>
                        <p className="text-xs text-muted-foreground">{p.farmer?.code} · {p.farmer?.province || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {p.cultures.map((c: string) => (
                          <span key={c} className="text-xs font-medium px-2 py-0.5 rounded bg-accent text-accent-foreground">{c}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{p.area.toLocaleString("pt-AO")} ha</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-muted-foreground">{p.lat && p.lon ? `${p.lat}, ${p.lon}` : "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={
                        p.status === "Verificada" ? "badge-active" :
                        p.status === "Pendente" ? "badge-pending" : "badge-suspended"
                      }>{p.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(p)} title="Editar parcela">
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
              <CardListSkeleton count={5} />
            ) : paginated.length === 0 ? (
              <EmptyState size="sm" icon={MapPin} />
            ) : paginated.map((p) => (
              <div key={p.id} className="p-3 space-y-1.5 active:bg-muted/40 cursor-pointer" onClick={() => openEdit(p)}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm truncate">{p.farmer?.full_name || "—"}</p>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className={`text-[10px] ${
                      p.status === "Verificada" ? "badge-active" :
                      p.status === "Pendente" ? "badge-pending" : "badge-suspended"
                    }`}>{p.status}</span>
                    <Edit className="h-3 w-3 text-muted-foreground" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                  <span className="font-mono">{p.parcel_code}</span>
                  <span>•</span>
                  {p.cultures.map((c: string) => (
                    <span key={c} className="text-xs font-medium px-1.5 py-0.5 rounded bg-accent text-accent-foreground">{c}</span>
                  ))}
                  <span>•</span>
                  <span className="font-semibold text-foreground">{p.area.toLocaleString("pt-AO")} ha</span>
                </div>
                {p.lat && p.lon && (
                  <p className="text-[10px] text-muted-foreground font-mono">{p.lat}, {p.lon}</p>
                )}
              </div>
            ))}
          </div>

          <div className="px-4 md:px-6 py-3 border-t border-border flex items-center justify-between text-xs md:text-sm text-muted-foreground">
            <span>{parcelPage?.meta.from ?? 0}–{parcelPage?.meta.to ?? 0} de {totalCount} parcelas</span>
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

export default Parcelas;
