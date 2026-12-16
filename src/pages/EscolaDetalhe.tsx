import { useEffect, useState, type ReactNode } from "react";
import { useParams, Link } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, MapPin, User, Users, Sprout, Droplets, Sun, Wheat, CheckCircle2, AlertTriangle, Plus,
  ClipboardEdit, AlertCircle, X, Send, FileText, Printer, ChevronLeft, ChevronRight, Search, Loader2,
  Phone, CircleDashed,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { FinancialSummaryCards } from "@/components/FinancialSummaryCards";
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { ApiError, getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import {
  ECAS_KEY, ECA_STATUS_LABELS, ISSUE_SEVERITIES, ISSUE_TYPES, PARCEL_CULTURES, PRODUCTION_PHASES,
  TRACKING_LABELS, TRACKING_STATUSES, ecasApi,
  type EcaFarmer, type EcaPhaseInput, type ProductionPhase, type TrackingStatus,
} from "@/integrations/api/ecas";

const PAGE_SIZE = 25;
const fmt = (n: number) => n.toLocaleString("pt-AO");
const fmtHa = (n: number) => `${n.toLocaleString("pt-AO", { maximumFractionDigits: 2 })} ha`;
const fmtDate = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("pt-AO") : "—");
const today = () => new Date().toISOString().slice(0, 10);

const phaseIcons: Record<ProductionPhase, LucideIcon> = {
  "Preparação": Sprout,
  "Sementeira": Sprout,
  "Crescimento": Sun,
  "Floração": Droplets,
  "Colheita": Wheat,
  "Pós-Colheita": CheckCircle2,
};

const phaseColors: Record<ProductionPhase, string> = {
  "Preparação": "bg-muted text-muted-foreground",
  "Sementeira": "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  "Crescimento": "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  "Floração": "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  "Colheita": "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
  "Pós-Colheita": "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
};

const trackingIcon: Record<TrackingStatus, ReactNode> = {
  no_prazo: <CheckCircle2 className="h-4 w-4 text-green-600" />,
  atrasado: <AlertTriangle className="h-4 w-4 text-yellow-600" />,
  concluido: <CheckCircle2 className="h-4 w-4 text-primary" />,
  sem_producao: <CircleDashed className="h-4 w-4 text-muted-foreground" />,
};

/** Sem permissão, sessão ou registo: repetir o pedido não muda a resposta. */
const retryUnlessFinal = (count: number, err: unknown) =>
  !(err instanceof ApiError && [401, 403, 404].includes(err.status)) && count < 2;

const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="text-xs text-destructive">{message}</p> : null;

/* ─────────────────────────── Diálogo: registar fase ─────────────────────────── */

const emptyPhaseForm = () => ({
  parcelId: "",
  culture: "",
  phase: "" as ProductionPhase | "",
  date: today(),
  notes: "",
  techNote: "",
  hasIssue: false,
  issueType: "",
  issueSeverity: "Baixa",
  issueDescription: "",
});

function PhaseDialog({ ecaId, farmer, onClose }: { ecaId: string; farmer: EcaFarmer | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyPhaseForm);
  const [isNewParcel, setIsNewParcel] = useState(false);
  const [newParcel, setNewParcel] = useState({ area: "", culture: "", lat: "", lon: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Ao abrir: próxima fase sugerida e a parcela da produção em curso.
  useEffect(() => {
    if (!farmer) return;
    const current = farmer.production?.current_phase;
    const next = current ? PRODUCTION_PHASES[Math.min(PRODUCTION_PHASES.indexOf(current) + 1, PRODUCTION_PHASES.length - 1)] : "Sementeira";
    setForm({
      ...emptyPhaseForm(),
      phase: next,
      parcelId: farmer.production?.parcel_id ?? (farmer.parcels.length === 1 ? farmer.parcels[0].id : ""),
    });
    setIsNewParcel(farmer.parcels.length === 0);
    setNewParcel({ area: "", culture: "", lat: "", lon: "" });
    setErrors({});
  }, [farmer]);

  const parcel = farmer?.parcels.find((p) => p.id === form.parcelId);
  // Escolher a cultura só faz sentido quando a parcela tem várias e não há produção nela.
  const needsCulture = !isNewParcel && parcel && parcel.cultures.length > 1 && farmer?.production?.parcel_id !== parcel.id;

  const mutation = useMutation({
    mutationFn: (input: EcaPhaseInput) => ecasApi.recordPhase(ecaId, farmer!.id, input),
    onSuccess: () => {
      toast({ title: "Fase registada", description: `${farmer?.full_name}: ${form.phase}.` });
      queryClient.invalidateQueries({ queryKey: [...ECAS_KEY, "detail", ecaId] });
      onClose();
    },
    onError: (err) => {
      setErrors(getFieldErrors(err));
      toast({ title: "Não foi possível registar a fase", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const submit = () => {
    const local: Record<string, string> = {};
    if (!form.phase) local.phase = "Escolha a fase.";
    if (!form.notes.trim()) local.notes = "Descreva as observações do campo.";
    if (isNewParcel && !newParcel.area) local["new_parcel.area"] = "Indique a área da nova parcela.";
    if (isNewParcel && !newParcel.culture) local["new_parcel.cultures"] = "Escolha a cultura da nova parcela.";
    if (!isNewParcel && !form.parcelId && !farmer?.production) local.parcel_id = "Selecione a parcela ou registe uma nova.";
    if (form.hasIssue && !form.issueType) local.issue_type = "Escolha o tipo de problema.";
    if (form.hasIssue && !form.issueDescription.trim()) local.issue_description = "Descreva o problema.";
    setErrors(local);
    if (Object.keys(local).length) return;

    const toNumber = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));
    mutation.mutate({
      ...(isNewParcel
        ? {
            new_parcel: {
              area: toNumber(newParcel.area)!,
              cultures: [newParcel.culture],
              lat: toNumber(newParcel.lat),
              lon: toNumber(newParcel.lon),
            },
          }
        : form.parcelId ? { parcel_id: form.parcelId } : {}),
      culture: needsCulture && form.culture ? form.culture : undefined,
      phase: form.phase as ProductionPhase,
      phase_date: form.date,
      notes: form.notes.trim(),
      tech_note: form.techNote.trim() || undefined,
      ...(form.hasIssue
        ? { issue_type: form.issueType, issue_severity: form.issueSeverity, issue_description: form.issueDescription.trim() }
        : {}),
    });
  };

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <Dialog open={!!farmer} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardEdit className="h-5 w-5 text-primary" />
            Registar fase de produção
          </DialogTitle>
          <DialogDescription>O registo fica no histórico do agricultor e nos registos do técnico.</DialogDescription>
        </DialogHeader>
        {farmer && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                <User className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-semibold text-sm">{farmer.full_name}</p>
                <p className="text-xs text-muted-foreground">
                  {farmer.production
                    ? `${farmer.production.culture} • Fase atual: ${farmer.production.current_phase}`
                    : "Sem produção registada: este registo inicia o acompanhamento."}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Parcela {farmer.production ? "" : "*"}</Label>
                {farmer.parcels.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setIsNewParcel((v) => !v)}>
                    {isNewParcel ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    {isNewParcel ? "Usar parcela existente" : "Nova parcela"}
                  </Button>
                )}
              </div>
              {!isNewParcel ? (
                <>
                  <Select value={form.parcelId} onValueChange={(v) => set({ parcelId: v, culture: "" })}>
                    <SelectTrigger><SelectValue placeholder="Selecionar parcela" /></SelectTrigger>
                    <SelectContent>
                      {farmer.parcels.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.code} — {fmtHa(p.area)} ({p.cultures.join(", ")})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {parcel && (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 rounded p-2">
                      <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                      {parcel.code} • {fmtHa(parcel.area)} • {parcel.cultures.join(", ")}
                      {parcel.lat !== null && parcel.lon !== null ? ` • GPS: ${parcel.lat}, ${parcel.lon}` : " • Sem GPS"}
                    </p>
                  )}
                  <FieldError message={errors.parcel_id} />
                </>
              ) : (
                <div className="space-y-3 p-3 rounded-lg border border-primary/20 bg-primary/5">
                  <p className="flex items-center gap-2 text-sm font-medium text-primary">
                    <Plus className="h-4 w-4" />
                    Nova parcela — P{farmer.parcels.length + 1}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Área (ha) *</Label>
                      <Input inputMode="decimal" placeholder="Ex.: 1.5" value={newParcel.area} onChange={(e) => setNewParcel((f) => ({ ...f, area: e.target.value }))} className="h-9" />
                      <FieldError message={errors["new_parcel.area"]} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Cultura *</Label>
                      <Select value={newParcel.culture} onValueChange={(v) => setNewParcel((f) => ({ ...f, culture: v }))}>
                        <SelectTrigger className="h-9"><SelectValue placeholder="Escolher" /></SelectTrigger>
                        <SelectContent>
                          {PARCEL_CULTURES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <FieldError message={errors["new_parcel.cultures"] ?? errors["new_parcel.cultures.0"]} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Latitude (GPS)</Label>
                      <Input inputMode="decimal" placeholder="Ex.: -12.5678" value={newParcel.lat} onChange={(e) => setNewParcel((f) => ({ ...f, lat: e.target.value }))} className="h-9" />
                      <FieldError message={errors["new_parcel.lat"]} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Longitude (GPS)</Label>
                      <Input inputMode="decimal" placeholder="Ex.: 14.2345" value={newParcel.lon} onChange={(e) => setNewParcel((f) => ({ ...f, lon: e.target.value }))} className="h-9" />
                      <FieldError message={errors["new_parcel.lon"]} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {needsCulture && parcel && (
              <div className="space-y-2">
                <Label>Cultura a acompanhar</Label>
                <Select value={form.culture} onValueChange={(v) => set({ culture: v })}>
                  <SelectTrigger><SelectValue placeholder={`Por omissão: ${parcel.cultures[0]}`} /></SelectTrigger>
                  <SelectContent>
                    {parcel.cultures.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FieldError message={errors.culture} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Fase *</Label>
                <Select value={form.phase} onValueChange={(v) => set({ phase: v as ProductionPhase })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar fase" /></SelectTrigger>
                  <SelectContent>
                    {PRODUCTION_PHASES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FieldError message={errors.phase} />
              </div>
              <div className="space-y-2">
                <Label>Data *</Label>
                <Input type="date" max={today()} value={form.date} onChange={(e) => set({ date: e.target.value })} />
                <FieldError message={errors.phase_date} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Observações do campo *</Label>
              <Textarea placeholder="Estado da cultura, condições do terreno…" value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} />
              <FieldError message={errors.notes} />
            </div>

            <div className="space-y-2">
              <Label>Nota técnica / recomendação</Label>
              <Textarea placeholder="Recomendações para o produtor…" value={form.techNote} onChange={(e) => set({ techNote: e.target.value })} rows={2} />
              <FieldError message={errors.tech_note} />
            </div>

            <div className="flex items-center space-x-2 p-3 rounded-lg border border-border">
              <Checkbox id="hasIssue" checked={form.hasIssue} onCheckedChange={(checked) => set({ hasIssue: checked === true })} />
              <Label htmlFor="hasIssue" className="text-sm cursor-pointer flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                Reportar problema nesta fase
              </Label>
            </div>

            {form.hasIssue && (
              <div className="space-y-3 p-3 rounded-lg border border-destructive/20 bg-destructive/5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs">Tipo de problema *</Label>
                    <Select value={form.issueType} onValueChange={(v) => set({ issueType: v })}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Selecionar" /></SelectTrigger>
                      <SelectContent>
                        {ISSUE_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <FieldError message={errors.issue_type} />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Gravidade</Label>
                    <Select value={form.issueSeverity} onValueChange={(v) => set({ issueSeverity: v })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {ISSUE_SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <FieldError message={errors.issue_severity} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Descrição do problema *</Label>
                  <Textarea placeholder="O que foi observado…" value={form.issueDescription} onChange={(e) => set({ issueDescription: e.target.value })} rows={2} className="text-sm" />
                  <FieldError message={errors.issue_description} />
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancelar</Button>
          <Button onClick={submit} disabled={mutation.isPending} className="gap-2">
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Registar fase
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Diálogo: reportar problema ─────────────────────────── */

const emptyIssueForm = () => ({ type: "", severity: "Média", description: "", affectedArea: "", actionTaken: "", needsSupport: false });

function IssueDialog({ ecaId, farmer, onClose }: { ecaId: string; farmer: EcaFarmer | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyIssueForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (farmer) {
      setForm(emptyIssueForm());
      setErrors({});
    }
  }, [farmer]);

  const mutation = useMutation({
    mutationFn: () =>
      ecasApi.reportIssue(ecaId, farmer!.id, {
        issue_type: form.type,
        issue_severity: form.severity,
        description: form.description.trim(),
        affected_area: form.affectedArea.trim() || undefined,
        action_taken: form.actionTaken.trim() || undefined,
        needs_support: form.needsSupport,
      }),
    onSuccess: () => {
      toast({ title: "Problema reportado", description: `${farmer?.full_name}: ${form.type} (${form.severity}).` });
      queryClient.invalidateQueries({ queryKey: [...ECAS_KEY, "detail", ecaId] });
      onClose();
    },
    onError: (err) => {
      setErrors(getFieldErrors(err));
      toast({ title: "Não foi possível reportar o problema", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const submit = () => {
    const local: Record<string, string> = {};
    if (!form.type) local.issue_type = "Escolha o tipo de problema.";
    if (!form.description.trim()) local.description = "Descreva o problema.";
    setErrors(local);
    if (!Object.keys(local).length) mutation.mutate();
  };

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <Dialog open={!!farmer} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-destructive" />
            Reportar problema na produção
          </DialogTitle>
          <DialogDescription>Fica registado na fase atual, sem a alterar.</DialogDescription>
        </DialogHeader>
        {farmer && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-destructive/5 border border-destructive/20">
              <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <User className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="font-semibold text-sm">{farmer.full_name}</p>
                <p className="text-xs text-muted-foreground">
                  {farmer.production ? `${farmer.production.culture} • Fase: ${farmer.production.current_phase}` : "Sem produção registada"}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Tipo de problema *</Label>
                <Select value={form.type} onValueChange={(v) => set({ type: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
                  <SelectContent>
                    {ISSUE_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FieldError message={errors.issue_type} />
              </div>
              <div className="space-y-2">
                <Label>Gravidade *</Label>
                <Select value={form.severity} onValueChange={(v) => set({ severity: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Baixa">Baixa — impacto mínimo</SelectItem>
                    <SelectItem value="Média">Média — redução parcial</SelectItem>
                    <SelectItem value="Alta">Alta — risco de perda significativa</SelectItem>
                    <SelectItem value="Crítica">Crítica — perda total iminente</SelectItem>
                  </SelectContent>
                </Select>
                <FieldError message={errors.issue_severity} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Descrição do problema *</Label>
              <Textarea placeholder="Sintomas, extensão do dano, partes da parcela afetadas…" value={form.description} onChange={(e) => set({ description: e.target.value })} rows={3} />
              <FieldError message={errors.description} />
            </div>
            <div className="space-y-2">
              <Label>Área afetada (estimativa)</Label>
              <Input placeholder="Ex.: 30% da parcela, 0.5 ha…" value={form.affectedArea} onChange={(e) => set({ affectedArea: e.target.value })} />
              <FieldError message={errors.affected_area} />
            </div>
            <div className="space-y-2">
              <Label>Ações já tomadas</Label>
              <Textarea placeholder="Medidas tomadas pelo produtor ou pelo técnico…" value={form.actionTaken} onChange={(e) => set({ actionTaken: e.target.value })} rows={2} />
              <FieldError message={errors.action_taken} />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="needsSupport" checked={form.needsSupport} onCheckedChange={(c) => set({ needsSupport: c === true })} />
              <Label htmlFor="needsSupport" className="text-sm cursor-pointer">Precisa de apoio técnico</Label>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancelar</Button>
          <Button variant="destructive" onClick={submit} disabled={mutation.isPending} className="gap-2">
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertCircle className="h-4 w-4" />}
            Reportar problema
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Separadores ─────────────────────────── */

function Pagination({ page, lastPage, from, to, total, onPage }: {
  page: number; lastPage: number; from?: number | null; to?: number | null; total: number; onPage: (p: number) => void;
}) {
  if (lastPage <= 1) return null;
  return (
    <div className="flex items-center justify-between text-sm">
      <p className="text-muted-foreground">A mostrar {fmt(from ?? 0)}–{fmt(to ?? 0)} de {fmt(total)}</p>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onPage(page - 1)} disabled={page <= 1}>
          <ChevronLeft className="h-4 w-4" /> Anterior
        </Button>
        <span className="text-xs text-muted-foreground">Pág. {page} de {lastPage}</span>
        <Button size="sm" variant="outline" onClick={() => onPage(page + 1)} disabled={page >= lastPage}>
          Seguinte <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function FarmersTab({ ecaId, tracking, canTrack, onPhase, onIssue }: {
  ecaId: string;
  tracking: Record<TrackingStatus, number>;
  canTrack: boolean;
  onPhase: (f: EcaFarmer) => void;
  onIssue: (f: EcaFarmer) => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | TrackingStatus>("all");
  const [page, setPage] = useState(1);
  const term = useDebouncedValue(search.trim(), 350);

  useEffect(() => setPage(1), [term, status]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [...ECAS_KEY, "detail", ecaId, "farmers", { term, status, page }],
    queryFn: () => ecasApi.farmers(ecaId, { search: term || undefined, tracking: status === "all" ? undefined : status, page, per_page: PAGE_SIZE }),
    placeholderData: keepPreviousData,
    retry: retryUnlessFinal,
  });

  const farmers = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm flex-wrap">
          {TRACKING_STATUSES.map((s) => (
            <button key={s} type="button" onClick={() => setStatus(status === s ? "all" : s)} aria-pressed={status === s}>
              <Badge variant={status === s ? "default" : "outline"} className="gap-1 cursor-pointer">
                {trackingIcon[s]}
                {fmt(tracking[s])} {TRACKING_LABELS[s]}
              </Badge>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Pesquisar por nome, código ou telefone…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-9" />
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-md border p-4 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : error ? (
        <ErrorState
          title={error instanceof ApiError && error.status === 403 ? "Sem acesso aos agricultores" : "Não foi possível carregar os agricultores"}
          description={getErrorMessage(error)}
          error={error instanceof Error ? error : null}
          onRetry={error instanceof ApiError && error.status === 403 ? undefined : () => refetch()}
        />
      ) : farmers.length === 0 ? (
        <Card className="p-12 text-center">
          <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">{term || status !== "all" ? "Nenhum agricultor encontrado" : "Esta escola ainda não tem agricultores inscritos"}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {term || status !== "all"
              ? "Ajuste a pesquisa ou o filtro de estado."
              : "Os agricultores aparecem aqui quando são registados com esta escola de campo."}
          </p>
        </Card>
      ) : (
        <>
          <div className={`rounded-md border overflow-x-auto transition-opacity ${isFetching ? "opacity-60" : ""}`}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produtor</TableHead>
                  <TableHead>Cultura</TableHead>
                  <TableHead>Área</TableHead>
                  <TableHead>Fase atual</TableHead>
                  <TableHead>Progresso</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-center">Visitas</TableHead>
                  <TableHead>Última observação</TableHead>
                  {canTrack && <TableHead className="text-center">Ações</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {farmers.map((farmer) => (
                  <TableRow key={farmer.id}>
                    <TableCell>
                      <Link to={`/agricultores/${farmer.id}`} className="font-medium text-primary hover:underline">{farmer.full_name}</Link>
                      <div className="text-xs text-muted-foreground">{farmer.code}</div>
                    </TableCell>
                    <TableCell>{farmer.production?.culture ?? (farmer.parcels[0]?.cultures.join(", ") || "—")}</TableCell>
                    <TableCell className="whitespace-nowrap">{farmer.area > 0 ? fmtHa(farmer.area) : "—"}</TableCell>
                    <TableCell>
                      {farmer.production ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${phaseColors[farmer.production.current_phase]}`}>
                          {farmer.production.current_phase}
                        </span>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2 min-w-[120px]">
                        <Progress value={farmer.production?.progress ?? 0} className="h-2" />
                        <span className="text-xs text-muted-foreground">{farmer.production?.progress ?? 0}%</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 whitespace-nowrap">{trackingIcon[farmer.tracking]}<span className="text-xs">{TRACKING_LABELS[farmer.tracking]}</span></div>
                    </TableCell>
                    <TableCell className="text-center">{fmt(farmer.visits)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate" title={farmer.last_note ?? undefined}>{farmer.last_note ?? "—"}</TableCell>
                    {canTrack && (
                      <TableCell>
                        <div className="flex items-center gap-1 justify-center">
                          <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => onPhase(farmer)}>
                            <ClipboardEdit className="h-3.5 w-3.5" /> Fase
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs border-destructive/40 text-destructive hover:bg-destructive/10"
                            onClick={() => onIssue(farmer)}
                            disabled={!farmer.production}
                            title={farmer.production ? undefined : "Registe primeiro uma fase para poder reportar problemas."}
                          >
                            <AlertCircle className="h-3.5 w-3.5" /> Problema
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={page} lastPage={data?.meta.last_page ?? 1} from={data?.meta.from} to={data?.meta.to} total={data?.meta.total ?? 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function LogsTab({ ecaId }: { ecaId: string }) {
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [...ECAS_KEY, "detail", ecaId, "logs", { issuesOnly, page }],
    queryFn: () => ecasApi.logs(ecaId, { issues_only: issuesOnly, page, per_page: 20 }),
    placeholderData: keepPreviousData,
    retry: retryUnlessFinal,
  });
  const logs = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center space-x-2">
        <Checkbox id="issuesOnly" checked={issuesOnly} onCheckedChange={(c) => { setIssuesOnly(c === true); setPage(1); }} />
        <Label htmlFor="issuesOnly" className="text-sm cursor-pointer">Mostrar só problemas</Label>
      </div>
      {isLoading ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
      ) : error ? (
        <ErrorState
          title="Não foi possível carregar os registos"
          description={getErrorMessage(error)}
          error={error instanceof Error ? error : null}
          onRetry={error instanceof ApiError && error.status === 403 ? undefined : () => refetch()}
        />
      ) : logs.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">{issuesOnly ? "Nenhum problema reportado" : "Nenhum registo do técnico"}</p>
          <p className="text-sm text-muted-foreground mt-1">Use os botões "Fase" ou "Problema" no separador Acompanhamento.</p>
        </Card>
      ) : (
        <>
          <div className="space-y-3">
            {logs.map((log) => {
              const Icon = phaseIcons[log.phase] ?? Sprout;
              const hasIssue = !!log.issue_type;
              return (
                <Card key={log.id} className={`p-4 ${hasIssue ? "border-destructive/30" : ""}`}>
                  <div className="flex items-start gap-3">
                    <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${hasIssue ? "bg-destructive/10" : phaseColors[log.phase] ?? "bg-muted"}`}>
                      {hasIssue ? <AlertCircle className="h-4 w-4 text-destructive" /> : <Icon className="h-4 w-4" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {log.farmer ? (
                          <Link to={`/agricultores/${log.farmer.id}`} className="font-semibold text-sm hover:underline">{log.farmer.full_name}</Link>
                        ) : <span className="font-semibold text-sm">Agricultor removido</span>}
                        <Badge variant="outline" className="text-xs">{log.phase}</Badge>
                        {hasIssue && <Badge variant="destructive" className="text-xs">{log.issue_type}</Badge>}
                        {hasIssue && log.issue_severity && (
                          <Badge variant={log.issue_severity === "Alta" || log.issue_severity === "Crítica" ? "destructive" : "secondary"} className="text-xs">
                            {log.issue_severity}
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">{fmtDate(log.phase_date)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1 flex-wrap">
                        <MapPin className="h-3 w-3" />
                        {log.parcel_code ? `Parcela ${log.parcel_code}` : "Sem parcela"}
                        {log.production && ` • ${log.production.culture}`}
                        {log.recorded_by && ` • Registado por ${log.recorded_by}`}
                      </p>
                      {log.notes && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line">{log.notes}</p>}
                      {log.tech_note && (
                        <p className="text-xs mt-1 flex items-center gap-1">
                          <FileText className="h-3 w-3 text-primary" />
                          <span className="text-primary font-medium">Nota técnica:</span> {log.tech_note}
                        </p>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={page} lastPage={data?.meta.last_page ?? 1} from={data?.meta.from} to={data?.meta.to} total={data?.meta.total ?? 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

/* ─────────────────────────── Página ─────────────────────────── */

const EscolaDetalhe = () => {
  const { id = "" } = useParams();
  const { hasPermission } = useAuth();
  const [phaseFarmer, setPhaseFarmer] = useState<EcaFarmer | null>(null);
  const [issueFarmer, setIssueFarmer] = useState<EcaFarmer | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [...ECAS_KEY, "detail", id],
    queryFn: () => ecasApi.show(id),
    enabled: !!id,
    retry: retryUnlessFinal,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-72" />
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10 rounded-md" />
          <div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-80" /></div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[88px]" />)}
        </div>
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    const status = error instanceof ApiError ? error.status : 0;
    return (
      <div className="space-y-6">
        <Link to="/escolas">
          <Button variant="ghost" className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar às Escolas de Campo</Button>
        </Link>
        {status === 404 ? (
          <EmptyState icon={MapPin} title="Escola de campo não encontrada" description="A escola pedida não existe ou foi removida. Volte à lista e escolha outra escola." />
        ) : (
          <Card>
            <ErrorState
              title={status === 403 ? "Sem acesso a esta escola de campo" : "Não foi possível carregar a escola de campo"}
              description={getErrorMessage(error)}
              error={error instanceof Error ? error : null}
              onRetry={status === 403 ? undefined : () => refetch()}
            />
            {isFetching && <p className="pb-6 text-center text-xs text-muted-foreground">A tentar novamente…</p>}
          </Card>
        )}
      </div>
    );
  }

  const { data: eca, stats } = data;
  const province = eca.municipality?.province;
  const provinceLink = province?.slug ? `/escolas/provincia/${province.slug}` : "/escolas";
  const canSeeFarmers = hasPermission("farmers.view");
  const canTrack = hasPermission("farmers.update");
  const location = [eca.village, eca.municipality?.name, province?.name].filter(Boolean).join(", ");

  const financial = stats.finance
    ? {
        recebido: stats.finance.received,
        gasto: stats.finance.spent,
        saldo: stats.finance.balance,
        beneficiarios: stats.finance.beneficiaries,
        totalFarmers: stats.finance.farmers,
        utilizationPct: stats.finance.utilization_pct,
      }
    : null;

  const summaryCards = [
    { label: "Agricultores inscritos", value: fmt(stats.farmers.total), hint: `${fmt(stats.farmers.women)} mulheres • ${fmt(stats.farmers.men)} homens` },
    { label: "Área das parcelas", value: fmtHa(stats.parcels.area), hint: `${fmt(stats.parcels.total)} parcelas` },
    { label: "Ciclos ativos", value: fmt(stats.active_cycles), hint: `${fmt(stats.tracking.concluido)} concluídos` },
    { label: "Visitas do mês", value: fmt(stats.visits_this_month), hint: `${fmt(stats.issues)} problemas reportados` },
  ];

  return (
    <div className="space-y-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem><BreadcrumbLink asChild><Link to="/escolas">Escolas de Campo</Link></BreadcrumbLink></BreadcrumbItem>
          {province && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem><BreadcrumbLink asChild><Link to={provinceLink}>{province.name}</Link></BreadcrumbLink></BreadcrumbItem>
            </>
          )}
          <BreadcrumbSeparator />
          <BreadcrumbItem><BreadcrumbPage>{eca.name}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <Link to={provinceLink}>
            <Button variant="ghost" size="icon" aria-label={`Voltar para ${province?.name ?? "Escolas de Campo"}`}><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="page-title">{eca.name}</h1>
              <Badge variant={eca.status === "active" ? "default" : "secondary"}>{ECA_STATUS_LABELS[eca.status] ?? eca.status}</Badge>
            </div>
            <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm text-muted-foreground mt-1">
              <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{location || "Localização não registada"}</span>
              <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" />Técnico: {eca.technician || "não atribuído"}</span>
            </div>
          </div>
        </div>
        <Link to={`/escolas/${eca.id}/ficha`}>
          <Button variant="outline" className="gap-2"><Printer className="h-4 w-4" />Ficha da Escola</Button>
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {summaryCards.map((c) => (
          <Card key={c.label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <p className="text-2xl font-bold">{c.value}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{c.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {financial && <FinancialSummaryCards title={`Resumo Financeiro — ${eca.name}`} data={financial} />}

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Distribuição por fase de produção</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {stats.phases.map(({ phase, farmers }) => {
              const Icon = phaseIcons[phase] ?? Sprout;
              return (
                <div key={phase} className={`rounded-lg p-3 text-center ${phaseColors[phase] ?? "bg-muted"}`}>
                  <Icon className="h-5 w-5 mx-auto mb-1" />
                  <p className="text-xs font-medium">{phase}</p>
                  <p className="text-xl font-bold">{fmt(farmers)}</p>
                </div>
              );
            })}
          </div>
          {stats.tracking.sem_producao > 0 && (
            <p className="text-xs text-muted-foreground mt-3">
              {fmt(stats.tracking.sem_producao)} agricultores ainda sem produção registada.
            </p>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue={canSeeFarmers ? "acompanhamento" : "resumo"}>
        <TabsList className="flex-wrap h-auto">
          {canSeeFarmers && <TabsTrigger value="acompanhamento">Acompanhamento ({fmt(stats.farmers.total)})</TabsTrigger>}
          {canSeeFarmers && <TabsTrigger value="registos">Registos do técnico ({fmt(stats.logs)})</TabsTrigger>}
          <TabsTrigger value="visitas">Visitas</TabsTrigger>
          <TabsTrigger value="resumo">Resumo</TabsTrigger>
        </TabsList>

        {canSeeFarmers && (
          <TabsContent value="acompanhamento">
            <FarmersTab ecaId={eca.id} tracking={stats.tracking} canTrack={canTrack} onPhase={setPhaseFarmer} onIssue={setIssueFarmer} />
          </TabsContent>
        )}

        {canSeeFarmers && (
          <TabsContent value="registos">
            <LogsTab ecaId={eca.id} />
          </TabsContent>
        )}

        <TabsContent value="visitas" className="space-y-4">
          {stats.visits.length === 0 ? (
            <Card className="p-12 text-center">
              <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">Sem visitas registadas</p>
              <p className="text-sm text-muted-foreground mt-1">Cada dia com registos de fase ou problemas conta como uma visita.</p>
            </Card>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Agricultores acompanhados</TableHead>
                    <TableHead>Registos</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.visits.map((visit) => (
                    <TableRow key={visit.date}>
                      <TableCell className="font-medium">{fmtDate(visit.date)}</TableCell>
                      <TableCell>
                        {visit.issues > 0
                          ? <Badge variant="destructive">{fmt(visit.issues)} {visit.issues === 1 ? "problema" : "problemas"}</Badge>
                          : <Badge variant="outline">Acompanhamento</Badge>}
                      </TableCell>
                      <TableCell><span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-muted-foreground" />{fmt(visit.farmers)}</span></TableCell>
                      <TableCell>{fmt(visit.records)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="resumo" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Informações da escola</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-muted-foreground">Província:</span><span className="font-medium">{province?.name ?? "—"}</span>
                  <span className="text-muted-foreground">Município:</span><span className="font-medium">{eca.municipality?.name ?? "—"}</span>
                  <span className="text-muted-foreground">Aldeia:</span><span className="font-medium">{eca.village || "—"}</span>
                  <span className="text-muted-foreground">Área declarada:</span><span className="font-medium">{eca.total_area ? fmtHa(eca.total_area) : "—"}</span>
                  <span className="text-muted-foreground">Data de criação:</span><span className="font-medium">{fmtDate(eca.created_at)}</span>
                  <span className="text-muted-foreground">Estado:</span><span className="font-medium">{ECA_STATUS_LABELS[eca.status] ?? eca.status}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Técnico responsável</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-y-2 text-sm">
                  <span className="text-muted-foreground">Nome:</span><span className="font-medium">{eca.technician || "Não atribuído"}</span>
                  <span className="text-muted-foreground">Telefone:</span>
                  <span className="font-medium">
                    {eca.technician_phone
                      ? <a href={`tel:${eca.technician_phone}`} className="inline-flex items-center gap-1 text-primary hover:underline"><Phone className="h-3 w-3" />{eca.technician_phone}</a>
                      : "—"}
                  </span>
                  <span className="text-muted-foreground">Dias de visita:</span><span className="font-medium">{fmt(stats.visits.length)}</span>
                  <span className="text-muted-foreground">Agricultores com PATEC:</span><span className="font-medium">{fmt(stats.farmers.with_patec)} de {fmt(stats.farmers.total)}</span>
                </div>
              </CardContent>
            </Card>
            <Card className="md:col-span-2">
              <CardHeader><CardTitle className="text-base">Culturas acompanhadas</CardTitle></CardHeader>
              <CardContent>
                {stats.cultures.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Ainda não há produção registada nesta escola.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {stats.cultures.map(({ culture, farmers }) => (
                      <Badge key={culture} variant="outline" className="gap-1 px-3 py-1">
                        <Wheat className="h-3 w-3" />{culture} ({fmt(farmers)})
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <PhaseDialog ecaId={eca.id} farmer={phaseFarmer} onClose={() => setPhaseFarmer(null)} />
      <IssueDialog ecaId={eca.id} farmer={issueFarmer} onClose={() => setIssueFarmer(null)} />
    </div>
  );
};

export default EscolaDetalhe;
