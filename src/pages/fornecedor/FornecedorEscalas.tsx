import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subMonths,
} from "date-fns";
import { pt } from "date-fns/locale";
import { CalendarCheck2, CalendarDays, ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog, Field } from "@/components/fornecedores/shared";
import { PORTAL_KEY } from "@/components/fornecedores/catalogSource";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { supplierPortalApi, type PortalSchedule, type PortalScheduleCalendar } from "@/integrations/api/supplierPortal";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const ALL_STORES = "all";
const KEY = [...PORTAL_KEY, "schedules"] as const;

type Draft = {
  id: string | null;
  seller_id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  note: string;
  color: string;
  editable: boolean;
};

/**
 * Escalas dos vendedores: clicar num dia (de hoje em diante) cria a escala
 * desse dia; clicar numa escala abre-a. O calendário, os vendedores que se
 * podem escalar, a cor sugerida e todas as regras (dias passados, uma por
 * vendedor e dia, horas) vêm da API (GET/POST/PATCH/DELETE
 * /supplier-portal/schedules).
 */
export default function FornecedorEscalas() {
  const [month, setMonth] = useState(() => new Date());
  const [storeId, setStoreId] = useState(ALL_STORES);
  const [draft, setDraft] = useState<Draft | null>(null);

  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  const from = format(gridStart, "yyyy-MM-dd");
  const to = format(gridEnd, "yyyy-MM-dd");
  const days = useMemo(() => eachDayOfInterval({ start: gridStart, end: gridEnd }), [from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [...KEY, from, to, storeId],
    queryFn: () => supplierPortalApi.schedules({ from, to, store_id: storeId === ALL_STORES ? undefined : storeId }),
    placeholderData: keepPreviousData,
  });

  const today = data?.meta.today ?? format(new Date(), "yyyy-MM-dd");
  const canManage = !!data?.meta.can_manage;
  const sellers = data?.sellers ?? [];

  const byDay = useMemo(() => {
    const map = new Map<string, PortalSchedule[]>();
    for (const s of data?.data ?? []) map.set(s.work_date, [...(map.get(s.work_date) ?? []), s]);
    return map;
  }, [data]);

  const openDay = (date: string) => {
    if (!canManage || date < today) return;
    if (sellers.length === 0) {
      toast.error(storeId === ALL_STORES ? "Não tem vendedores ativos: crie-os em Vendedores." : "Esta loja não tem vendedores ativos.");
      return;
    }
    setDraft({ id: null, seller_id: "", work_date: date, start_time: "08:00", end_time: "17:00", note: "", color: "", editable: true });
  };

  const openEntry = (entry: PortalSchedule) => setDraft({
    id: entry.id,
    seller_id: entry.seller_id ?? "",
    work_date: entry.work_date,
    start_time: entry.start_time,
    end_time: entry.end_time,
    note: entry.note ?? "",
    color: entry.color ?? "",
    editable: entry.editable,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Escalas"
        description={canManage ? "Clique num dia do calendário para escalar um vendedor. Clique numa escala para a alterar." : "Os turnos agendados dos vendedores."}
        icon={CalendarDays}
        actions={(data?.stores.length ?? 0) > 1 && (
          <div className="w-56">
            <Select value={storeId} onValueChange={setStoreId}>
              <SelectTrigger aria-label="Loja"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STORES}>Todas as lojas</SelectItem>
                {data?.stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      />

      {isError ? (
        <ErrorState title="Não foi possível carregar as escalas" description={getErrorMessage(error)} onRetry={() => refetch()} />
      ) : (
        <Card>
          <CardContent className="p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth((m) => subMonths(m, 1))}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h2 className="min-w-[180px] text-lg font-bold capitalize">{format(month, "MMMM 'de' yyyy", { locale: pt })}</h2>
                <Button variant="outline" size="icon" aria-label="Mês seguinte" onClick={() => setMonth((m) => addMonths(m, 1))}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              </div>
              <Button variant="outline" size="sm" onClick={() => setMonth(new Date())}>
                <CalendarCheck2 className="mr-1.5 h-4 w-4" /> Hoje
              </Button>
            </div>

            {canManage && !isLoading && sellers.length === 0 && (
              <p className="mb-3 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
                {storeId === ALL_STORES ? "Ainda não tem vendedores ativos: crie-os em Vendedores para os poder escalar." : "Esta loja não tem vendedores ativos."}
              </p>
            )}

            {isLoading ? (
              <div className="py-16 text-center text-muted-foreground"><Loader2 className="mr-2 inline h-6 w-6 animate-spin" />A carregar…</div>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <div className="grid grid-cols-7 bg-muted/50">
                  {WEEKDAYS.map((d) => <div key={d} className="border-b py-2 text-center text-xs font-medium text-muted-foreground">{d}</div>)}
                </div>
                <div className="grid grid-cols-7">
                  {days.map((day) => {
                    const key = format(day, "yyyy-MM-dd");
                    const inMonth = isSameMonth(day, month);
                    const past = key < today;
                    const clickable = canManage && !past;
                    const entries = byDay.get(key) ?? [];
                    return (
                      <div
                        key={key}
                        role={clickable ? "button" : undefined}
                        tabIndex={clickable ? 0 : undefined}
                        aria-label={clickable ? `Criar escala em ${format(day, "d 'de' MMMM", { locale: pt })}` : undefined}
                        onClick={() => openDay(key)}
                        onKeyDown={(e) => { if (clickable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDay(key); } }}
                        className={cn(
                          "group relative min-h-[96px] border-b border-r p-1.5 text-left align-top transition-colors",
                          !inMonth && "bg-muted/20",
                          past && "bg-muted/30",
                          clickable && "cursor-pointer hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                        )}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className={cn(
                            "text-xs",
                            key === today ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
                              : !inMonth || past ? "text-muted-foreground/60" : "text-foreground",
                          )}>
                            {format(day, "d")}
                          </span>
                          {clickable && <Plus className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
                        </div>
                        <div className="space-y-1">
                          {entries.map((entry) => (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={(e) => { e.stopPropagation(); openEntry(entry); }}
                              className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium text-white"
                              style={{ backgroundColor: entry.color ?? "#3B82F6" }}
                              title={`${entry.seller_name} · ${entry.start_time}–${entry.end_time}${entry.note ? ` · ${entry.note}` : ""}`}
                            >
                              {entry.start_time} {entry.seller_name}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ScheduleDialog draft={draft} calendar={data} onClose={() => setDraft(null)} />
    </div>
  );
}

function ScheduleDialog({ draft, calendar, onClose }: { draft: Draft | null; calendar: PortalScheduleCalendar | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Draft | null>(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { setForm(draft); setErrors({}); }, [draft]);

  const sellers = calendar?.sellers ?? [];
  const sameDay = (calendar?.data ?? []).filter((s) => form && s.work_date === form.work_date && s.id !== form.id);
  const readOnly = !!form && !form.editable;

  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setForm((f) => (f ? { ...f, [field]: value } : f));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const done = (message: string) => {
    toast.success(message);
    qc.invalidateQueries({ queryKey: KEY });
    onClose();
  };
  const onError = (err: unknown) => {
    const fields = getFieldErrors(err);
    setErrors(fields);
    if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
  };

  const save = useMutation({
    mutationFn: () => supplierPortalApi.saveSchedule({
      seller_id: form!.seller_id,
      work_date: form!.work_date,
      start_time: form!.start_time,
      end_time: form!.end_time,
      note: form!.note.trim() || null,
      color: form!.color || null,
    }, form!.id ?? undefined),
    onSuccess: () => done(form?.id ? "Escala alterada" : "Escala criada"),
    onError,
  });
  const remove = useMutation({
    mutationFn: () => supplierPortalApi.removeSchedule(form!.id!),
    onSuccess: () => done("Escala removida"),
    onError: (err) => { setConfirmDelete(false); onError(err); },
  });

  const busy = save.isPending || remove.isPending;
  const canSave = !!form && !!form.seller_id && !!form.start_time && !!form.end_time && !busy;
  const dateLabel = form ? format(new Date(`${form.work_date}T00:00:00`), "EEEE, d 'de' MMMM 'de' yyyy", { locale: pt }) : "";

  return (
    <>
      <Dialog open={!!form} onOpenChange={(o) => !o && !busy && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{!form?.id ? "Nova escala" : readOnly ? "Escala" : "Alterar escala"}</DialogTitle>
            <DialogDescription>{dateLabel}</DialogDescription>
          </DialogHeader>
          {readOnly && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Esta escala já passou (ou não a pode alterar): só consulta.</p>
          )}
          {form && (
            <form id="schedule-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (canSave && !readOnly) save.mutate(); }}>
              <Field label="Vendedor" required error={errors.seller_id} className="sm:col-span-2">
                <Select
                  value={form.seller_id}
                  disabled={readOnly}
                  onValueChange={(v) => {
                    if (!v) return;
                    set("seller_id", v);
                    if (!form.color || !form.id) set("color", sellers.find((s) => s.id === v)?.color ?? "");
                  }}
                >
                  <SelectTrigger aria-label="Vendedor"><SelectValue placeholder="Selecione o vendedor" /></SelectTrigger>
                  <SelectContent>
                    {sellers.map((s) => {
                      const busyDay = sameDay.find((e) => e.seller_id === s.id);
                      return (
                        <SelectItem key={s.id} value={s.id} disabled={!!busyDay}>
                          {s.name}{busyDay ? ` — já escalado (${busyDay.start_time}–${busyDay.end_time})` : ""}
                        </SelectItem>
                      );
                    })}
                    {form.id && form.seller_id && !sellers.some((s) => s.id === form.seller_id) && (
                      <SelectItem value={form.seller_id} disabled>Vendedor desativado</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Hora de entrada" htmlFor="schedule-start" required error={errors.start_time}>
                <Input id="schedule-start" type="time" value={form.start_time} disabled={readOnly} onChange={(e) => set("start_time", e.target.value)} />
              </Field>
              <Field label="Hora de saída" htmlFor="schedule-end" required error={errors.end_time}>
                <Input id="schedule-end" type="time" value={form.end_time} disabled={readOnly} onChange={(e) => set("end_time", e.target.value)} />
              </Field>
              <Field label="Descrição" htmlFor="schedule-note" error={errors.note} className="sm:col-span-2">
                <Textarea id="schedule-note" rows={2} maxLength={500} value={form.note} disabled={readOnly} placeholder="Ex.: cobertura de fim de semana" onChange={(e) => set("note", e.target.value)} />
              </Field>
              <Field label="Cor" htmlFor="schedule-color" error={errors.color} hint="Sugerida pela última escala do vendedor">
                <div className="flex items-center gap-2">
                  <input
                    id="schedule-color"
                    type="color"
                    value={form.color || "#3B82F6"}
                    disabled={readOnly}
                    onChange={(e) => set("color", e.target.value.toUpperCase())}
                    className="h-9 w-14 cursor-pointer rounded border disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{form.color || "automática"}</span>
                </div>
              </Field>
              {errors.work_date && <p className="text-sm text-destructive sm:col-span-2">{errors.work_date}</p>}
            </form>
          )}
          <DialogFooter className="flex items-center sm:justify-between">
            {form?.id && !readOnly ? (
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 className="mr-1.5 h-4 w-4" /> Remover
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>{readOnly ? "Fechar" : "Cancelar"}</Button>
              {!readOnly && (
                <Button type="submit" form="schedule-form" disabled={!canSave}>
                  {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Guardar
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        title="Remover a escala?"
        description={form ? `A escala de ${sellers.find((s) => s.id === form.seller_id)?.name ?? "este vendedor"} neste dia é removida.` : ""}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
