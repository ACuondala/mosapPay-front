import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  CheckCheck, CheckCircle2, ExternalLink, Loader2, Pencil, RefreshCw, RotateCcw, Search, Sparkles, XCircle,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import ListPager from "@/components/ListPager";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { useMunicipalityOptions, useProvinceOptions } from "@/hooks/useFarmers";
import {
  type AcceptResult,
  type InferenceSource,
  type LocationInference,
  type LocationInferenceFilters,
  useLocationInferenceActions,
  useLocationInferences,
} from "@/hooks/useLocationInferences";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { getErrorMessage } from "@/integrations/api/client";

const PER_PAGE = 25;

const SOURCE_LABEL: Record<InferenceSource, string> = {
  shared_bi: "BI partilhado",
  same_phone: "Mesmo telefone",
  single_eca: "Única ECA do município",
  phone_neighbor_cluster: "Telefones vizinhos",
};

function confidenceClass(c: number) {
  if (c >= 85) return "bg-success/15 text-success border-success/30";
  if (c >= 60) return "bg-warning/15 text-warning border-warning/30";
  return "bg-muted text-muted-foreground border-border";
}

function SuggestionCell({ row }: { row: LocationInference }) {
  const s = row.suggestion;
  if (!s) return <span className="text-xs italic text-muted-foreground">Sem sugestão automática</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="cursor-help">
          <div className="font-medium">{s.eca ?? "—"}</div>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant="outline" className={confidenceClass(s.confidence)}>{s.confidence}%</Badge>
            <span className="text-xs text-muted-foreground">{SOURCE_LABEL[s.source] ?? s.source}</span>
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <div className="space-y-1 text-xs">
          {s.source === "phone_neighbor_cluster" ? (
            <>
              <div>{s.votes}/{s.total_neighbors} vizinhos nesta ECA • número mais próximo a {s.min_phone_distance}</div>
              <div>
                Confiança = acerto medido em {s.calibration_sample ?? 0} casos semelhantes
                {(s.calibration_sample ?? 0) < 30 && " (amostra pequena: confiança limitada)"}
              </div>
            </>
          ) : (
            <div>{SOURCE_LABEL[s.source]}</div>
          )}
          {s.alternatives.length > 0 && (
            <div>
              <div className="mt-1 font-semibold">Alternativas:</div>
              {s.alternatives.map((a) => <div key={a.eca_id}>• {a.eca ?? "—"} ({a.votes} votos)</div>)}
            </div>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

const SKIP_REASON: Record<AcceptResult["skipped"][number]["reason"], string> = {
  not_found: "já tem ECA ou fora do âmbito",
  no_suggestion: "sem sugestão",
  low_confidence: "confiança baixa",
  stale: "sugestão desactualizada",
};

function describeSkipped(result: AcceptResult) {
  if (!result.skipped.length) return undefined;
  const counts = result.skipped.reduce<Record<string, number>>((acc, s) => {
    acc[s.reason] = (acc[s.reason] ?? 0) + 1;
    return acc;
  }, {});
  return "Ignoradas: " + Object.entries(counts).map(([r, n]) => `${n} ${SKIP_REASON[r as keyof typeof SKIP_REASON] ?? r}`).join(", ");
}

export default function RevisaoInferencias() {
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission("farmers.update");

  const [search, setSearch] = useState("");
  const [provinceId, setProvinceId] = useState("all");
  const [withSuggestion, setWithSuggestion] = useState<LocationInferenceFilters["withSuggestion"]>("all");
  const [minConfidence, setMinConfidence] = useState(0);
  const [includeRejected, setIncludeRejected] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [rejecting, setRejecting] = useState<LocationInference | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [editing, setEditing] = useState<LocationInference | null>(null);
  const [editProvince, setEditProvince] = useState("");
  const [editMunicipality, setEditMunicipality] = useState("");
  const [editEca, setEditEca] = useState("");

  const debouncedSearch = useDebouncedValue(search, 350);
  const debouncedConfidence = useDebouncedValue(minConfidence, 300);

  const filters: LocationInferenceFilters = {
    includeRejected, provinceId, withSuggestion, minConfidence: debouncedConfidence,
    search: debouncedSearch, page, perPage: PER_PAGE,
  };
  const { data, isLoading, isFetching, error, refetch } = useLocationInferences(filters);
  const { accept, reject, restore, assign } = useLocationInferenceActions();
  const busy = accept.isPending || reject.isPending || restore.isPending || assign.isPending;

  const provinceOptions = useProvinceOptions();
  const municipalityOptions = useMunicipalityOptions(editProvince || undefined);
  const editEcas = useMemo(
    () => (provinceOptions.data?.find((p) => p.id === editProvince)?.ecas ?? []).filter((e) => e.municipality_id === editMunicipality),
    [provinceOptions.data, editProvince, editMunicipality],
  );

  const rows = data?.data ?? [];
  const stats = data?.stats;
  const minBatch = data?.meta.batch_min_confidence ?? 75;
  const eligibleOnPage = rows.filter((r) => !r.rejected && (r.suggestion?.confidence ?? 0) >= minBatch);

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
    setSelected(new Set());
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runAccept = (body: { farmer_ids: string[] } | { all_eligible: true }, label: string) =>
    accept.mutate(body, {
      onSuccess: (result) => {
        toast.success(`${result.applied} ${label}`, { description: describeSkipped(result) });
        setSelected(new Set());
        setConfirmAll(false);
      },
      onError: (e) => toast.error("Erro ao aceitar", { description: getErrorMessage(e) }),
    });

  const acceptOne = (row: LocationInference) => runAccept({ farmer_ids: [row.farmer_id] }, `ECA aceite para ${row.code}`);

  const confirmReject = () => {
    if (!rejecting) return;
    reject.mutate(
      { farmerId: rejecting.farmer_id, notes: rejectNotes.trim() },
      {
        onSuccess: () => {
          toast.success("Sugestão recusada");
          setRejecting(null);
          setRejectNotes("");
        },
        onError: (e) => toast.error("Erro ao recusar", { description: getErrorMessage(e) }),
      },
    );
  };

  const undoReject = (row: LocationInference) =>
    restore.mutate(row.farmer_id, {
      onSuccess: () => toast.success("Recusa anulada"),
      onError: (e) => toast.error("Erro", { description: getErrorMessage(e) }),
    });

  const openEdit = (row: LocationInference) => {
    setEditing(row);
    setEditProvince(row.province_id);
    setEditMunicipality(row.municipality_id);
    setEditEca(row.suggestion?.eca_id ?? "");
  };

  const saveEdit = () => {
    if (!editing || !editMunicipality || !editEca) return;
    assign.mutate(
      { farmerId: editing.farmer_id, municipalityId: editMunicipality, ecaId: editEca },
      {
        onSuccess: () => {
          toast.success("Localização actualizada");
          setEditing(null);
        },
        onError: (e) => toast.error("Erro ao gravar", { description: getErrorMessage(e) }),
      },
    );
  };

  const actions = (row: LocationInference, compact: boolean) => {
    if (!canUpdate) return null;
    if (row.rejected) {
      return (
        <Button size="sm" variant={compact ? "ghost" : "outline"} onClick={() => undoReject(row)} disabled={busy} title="Anular recusa">
          <RotateCcw className="h-4 w-4" />
          {!compact && <span className="ml-1">Anular recusa</span>}
        </Button>
      );
    }
    return (
      <>
        {row.suggestion && (
          <>
            <Button size="sm" variant={compact ? "ghost" : "outline"} className="text-success" onClick={() => acceptOne(row)} disabled={busy} title="Aceitar" aria-label={`Aceitar sugestão para ${row.code}`}>
              <CheckCircle2 className="h-4 w-4" />
              {!compact && <span className="ml-1">Aceitar</span>}
            </Button>
            <Button size="sm" variant={compact ? "ghost" : "outline"} className="text-destructive" onClick={() => setRejecting(row)} disabled={busy} title="Recusar" aria-label={`Recusar sugestão para ${row.code}`}>
              <XCircle className="h-4 w-4" />
              {!compact && <span className="ml-1">Recusar</span>}
            </Button>
          </>
        )}
        <Button size="sm" variant={compact ? "ghost" : "outline"} onClick={() => openEdit(row)} disabled={busy} title="Escolher a ECA" aria-label={`Escolher ECA para ${row.code}`}>
          <Pencil className="h-4 w-4" />
        </Button>
      </>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revisão de Inferências"
        description="Agricultores sem ECA: confirme, recuse ou corrija as sugestões calculadas pela API"
        icon={Sparkles}
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Actualizar
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Sem ECA (pendentes)", value: stats?.pending },
          { label: "Com sugestão", value: stats?.with_suggestion },
          { label: `Confiança alta (≥${minBatch}%)`, value: stats?.high_confidence, cls: "text-success" },
          { label: "Recusadas", value: stats?.rejected },
        ].map((k) => (
          <Card key={k.label}>
            <CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">{k.label}</CardTitle></CardHeader>
            <CardContent className={`text-2xl font-bold tabular-nums ${k.cls ?? ""}`}>{k.value?.toLocaleString("pt-AO") ?? "—"}</CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="inf-search" className="text-xs">Pesquisa</Label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input id="inf-search" className="pl-8" placeholder="Nome, código ou telefone" value={search} onChange={(e) => resetPage(setSearch)(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Província</Label>
            <Select value={provinceId} onValueChange={resetPage(setProvinceId)}>
              <SelectTrigger aria-label="Província"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {(data?.provinces ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Sugestão</Label>
            <Select value={withSuggestion} onValueChange={(v) => resetPage(setWithSuggestion)(v as LocationInferenceFilters["withSuggestion"])}>
              <SelectTrigger aria-label="Sugestão"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="yes">Com sugestão</SelectItem>
                <SelectItem value="no">Sem sugestão</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Confiança mínima: {minConfidence}%</Label>
            <Slider value={[minConfidence]} onValueChange={(v) => resetPage(setMinConfidence)(v[0])} min={0} max={100} step={5} aria-label="Confiança mínima" />
          </div>
          <div className="flex items-center gap-2 md:col-span-2 lg:col-span-4">
            <Switch id="inf-rejected" checked={includeRejected} onCheckedChange={resetPage(setIncludeRejected)} />
            <Label htmlFor="inf-rejected" className="text-sm">Mostrar sugestões recusadas</Label>
          </div>
        </CardContent>
      </Card>

      {canUpdate && (selected.size > 0 || (data?.meta.batch_eligible ?? 0) > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-primary/5 px-4 py-3 text-sm">
          <span>
            {selected.size > 0
              ? <><strong>{selected.size}</strong> sugestões seleccionadas</>
              : <><strong>{data?.meta.batch_eligible}</strong> sugestões com confiança ≥ {minBatch}% nos filtros actuais</>}
          </span>
          <div className="flex gap-2">
            {selected.size > 0 ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setSelected(new Set())}>Limpar</Button>
                <Button size="sm" disabled={busy} onClick={() => runAccept({ farmer_ids: [...selected] }, "sugestões aceites")}>
                  {accept.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCheck className="mr-2 h-4 w-4" />}
                  Aceitar seleccionadas
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmAll(true)}>
                <CheckCheck className="mr-2 h-4 w-4" /> Aceitar todas as de confiança alta
              </Button>
            )}
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive"><AlertDescription>{getErrorMessage(error)}</AlertDescription></Alert>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nada para rever" description="Não há agricultores sem ECA com os filtros actuais." />
          ) : (
            <TooltipProvider>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {canUpdate && (
                        <TableHead className="w-8">
                          <Checkbox
                            aria-label="Seleccionar as elegíveis desta página"
                            checked={eligibleOnPage.length > 0 && eligibleOnPage.every((r) => selected.has(r.farmer_id))}
                            onCheckedChange={(v) => setSelected(v ? new Set(eligibleOnPage.map((r) => r.farmer_id)) : new Set())}
                            disabled={eligibleOnPage.length === 0}
                          />
                        </TableHead>
                      )}
                      <TableHead>Agricultor</TableHead>
                      <TableHead>Localização actual</TableHead>
                      <TableHead>ECA sugerida</TableHead>
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const eligible = !r.rejected && (r.suggestion?.confidence ?? 0) >= minBatch;
                      return (
                        <TableRow key={r.farmer_id} className={r.rejected ? "opacity-60" : ""}>
                          {canUpdate && (
                            <TableCell>
                              {eligible && (
                                <Checkbox aria-label={`Seleccionar ${r.code}`} checked={selected.has(r.farmer_id)} onCheckedChange={() => toggle(r.farmer_id)} />
                              )}
                            </TableCell>
                          )}
                          <TableCell>
                            <div className="font-medium">{r.full_name}</div>
                            <div className="text-xs text-muted-foreground">
                              <Link to={`/agricultores/${r.code}`} className="inline-flex items-center gap-1 hover:underline">
                                {r.code} <ExternalLink className="h-3 w-3" />
                              </Link>
                              {r.phone && <> • {r.phone}</>}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{r.province}</div>
                            <div>{r.municipality}</div>
                            <Badge variant="outline" className="border-warning/30 text-warning">ECA em falta</Badge>
                          </TableCell>
                          <TableCell>
                            <SuggestionCell row={r} />
                            {r.rejected && <Badge variant="outline" className="mt-1 text-muted-foreground">Recusada</Badge>}
                          </TableCell>
                          <TableCell><div className="flex justify-end gap-1">{actions(r, true)}</div></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="divide-y md:hidden">
                {rows.map((r) => (
                  <div key={r.farmer_id} className={`space-y-2 p-4 ${r.rejected ? "opacity-60" : ""}`}>
                    <div>
                      <div className="font-medium">{r.full_name}</div>
                      <div className="text-xs text-muted-foreground">{r.code}{r.phone && ` • ${r.phone}`} • {r.municipality}, {r.province}</div>
                    </div>
                    <SuggestionCell row={r} />
                    <div className="flex flex-wrap gap-2 pt-1">{actions(r, false)}</div>
                  </div>
                ))}
              </div>
            </TooltipProvider>
          )}
        </CardContent>
      </Card>

      <ListPager meta={data?.meta} onPageChange={(p) => { setPage(p); setSelected(new Set()); }} loading={isFetching && !isLoading} />

      <Dialog open={confirmAll} onOpenChange={setConfirmAll}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aceitar sugestões de confiança alta</DialogTitle>
            <DialogDescription>
              Vai atribuir a ECA sugerida a todos os agricultores com confiança ≥ {minBatch}% no seu âmbito (excepto as
              recusadas). A API recalcula cada sugestão antes de gravar e regista tudo na auditoria.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAll(false)}>Cancelar</Button>
            <Button onClick={() => runAccept({ all_eligible: true }, "sugestões aceites")} disabled={busy}>
              {accept.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Aceitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recusar sugestão</DialogTitle>
            <DialogDescription>
              {rejecting?.full_name} ({rejecting?.code}): {rejecting?.suggestion?.eca}. Se a sugestão mudar, volta a aparecer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="inf-notes">Motivo (opcional)</Label>
            <Input id="inf-notes" value={rejectNotes} maxLength={500} onChange={(e) => setRejectNotes(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={confirmReject} disabled={busy}>
              {reject.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Recusar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escolher a ECA</DialogTitle>
            <DialogDescription>{editing?.full_name} ({editing?.code})</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Província</Label>
              <Select value={editProvince} onValueChange={(v) => { setEditProvince(v); setEditMunicipality(""); setEditEca(""); }}>
                <SelectTrigger aria-label="Província do agricultor"><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                <SelectContent>
                  {(provinceOptions.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Município</Label>
              <Select value={editMunicipality} onValueChange={(v) => { setEditMunicipality(v); setEditEca(""); }} disabled={!editProvince}>
                <SelectTrigger aria-label="Município do agricultor"><SelectValue placeholder={editProvince ? "Seleccionar" : "Escolha a província"} /></SelectTrigger>
                <SelectContent>
                  {(municipalityOptions.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>ECA</Label>
              <Select value={editEca} onValueChange={setEditEca} disabled={!editMunicipality}>
                <SelectTrigger aria-label="ECA do agricultor"><SelectValue placeholder={editMunicipality ? "Seleccionar" : "Escolha o município"} /></SelectTrigger>
                <SelectContent>
                  {editEcas.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button onClick={saveEdit} disabled={busy || !editMunicipality || !editEca}>
              {assign.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Gravar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
