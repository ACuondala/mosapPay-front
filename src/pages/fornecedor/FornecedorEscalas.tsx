import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addMonths,
  subMonths,
  format,
  isSameMonth,
  isToday,
  isBefore,
  startOfDay,
} from "date-fns";
import { pt } from "date-fns/locale";
import { api } from "@/integrations/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarCheck2,
  Loader2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

interface StoreOption {
  id: string;
  name: string;
  status: string;
}

interface Seller {
  id: string;
  full_name: string;
  is_active: boolean;
  store_id: string | null;
}

interface ScheduleEntry {
  id: string;
  seller_id: string;
  seller_name: string | null;
  work_date: string;
  start_time: string;
  end_time: string;
  note: string | null;
  color: string | null;
}

const COLOR_PALETTE = [
  "#3B82F6",
  "#F97316",
  "#10B981",
  "#8B5CF6",
  "#EC4899",
  "#F59E0B",
  "#14B8A6",
  "#EF4444",
];

function colorForSeller(sellerId: string): string {
  let hash = 0;
  for (let i = 0; i < sellerId.length; i++)
    hash = (hash * 31 + sellerId.charCodeAt(i)) >>> 0;
  return COLOR_PALETTE[hash % COLOR_PALETTE.length];
}

const emptyForm = () => ({
  id: null as string | null,
  seller_id: "",
  work_date: "",
  start_time: "08:00",
  end_time: "17:00",
  note: "",
  color: "",
});

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const FornecedorEscalas = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [storeId, setStoreId] = useState<string>("");
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(() => new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Lojas do fornecedor
  useEffect(() => {
    if (!supplier?.id) return;
    api
      .get<{ data: StoreOption[] }>("/supplier-store", {
        supplier_id: supplier.id,
        order_by: "name",
        per_page: 999,
      })
      .then((res) => {
        const rows = res.data || [];
        setStores(rows);
        setStoreId((prev) => prev || rows[0]?.id || "");
      })
      .catch(() => setStores([]));
  }, [supplier?.id]);

  const gridStart = useMemo(
    () => startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 }),
    [currentMonth],
  );
  const gridEnd = useMemo(
    () => endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 }),
    [currentMonth],
  );
  const days = useMemo(
    () => eachDayOfInterval({ start: gridStart, end: gridEnd }),
    [gridStart, gridEnd],
  );

  // Vendedores activos da loja seleccionada
  useEffect(() => {
    if (!supplier?.id || !storeId) {
      setSellers([]);
      return;
    }
    api
      .get<{ data: Seller[] }>("/supplier-seller", {
        supplier_id: supplier.id,
        store_id: storeId,
        per_page: 999,
      })
      .then((res) => setSellers((res.data || []).filter((s) => s.is_active)))
      .catch(() => setSellers([]));
  }, [supplier?.id, storeId]);

  const load = () => {
    const sellerIds = sellers.map((s) => s.id);
    if (sellerIds.length === 0) {
      setSchedules([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .get<{ data: ScheduleEntry[] }>("/supplier-seller-schedule", {
        seller_id_in: sellerIds.join(","),
        work_date_gte: format(gridStart, "yyyy-MM-dd"),
        work_date_lte: format(gridEnd, "yyyy-MM-dd"),
        per_page: 999,
      })
      .then((res) => setSchedules(res.data || []))
      .catch(() => setSchedules([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, [sellers, gridStart, gridEnd]);

  const schedulesByDay = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    for (const s of schedules) {
      const key = s.work_date;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return map;
  }, [schedules]);

  // Última cor usada por vendedor — sugestão ao criar uma nova escala.
  const lastColorBySeller = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of schedules) if (s.color) map.set(s.seller_id, s.color);
    return map;
  }, [schedules]);

  const openNewFor = (day: Date) => {
    if (isBefore(startOfDay(day), startOfDay(new Date()))) {
      toast.error("Não é possível criar escala para dias anteriores");
      return;
    }
    setForm({ ...emptyForm(), work_date: format(day, "yyyy-MM-dd") });
    setModalOpen(true);
  };

  const openEdit = (entry: ScheduleEntry) => {
    setForm({
      id: entry.id,
      seller_id: entry.seller_id,
      work_date: entry.work_date,
      start_time: entry.start_time.slice(0, 5),
      end_time: entry.end_time.slice(0, 5),
      note: entry.note || "",
      color: entry.color || colorForSeller(entry.seller_id),
    });
    setModalOpen(true);
  };

  const handleSellerChange = (sellerId: string) => {
    setForm((f) => ({
      ...f,
      seller_id: sellerId,
      color:
        f.color || lastColorBySeller.get(sellerId) || colorForSeller(sellerId),
    }));
  };

  const save = async () => {
    if (!form.seller_id) {
      toast.error("Seleccione o vendedor");
      return;
    }
    if (!form.work_date) {
      toast.error("Indique a data");
      return;
    }
    if (!form.start_time || !form.end_time) {
      toast.error("Indique a hora de entrada e de saída");
      return;
    }
    if (form.start_time >= form.end_time) {
      toast.error("A hora de entrada tem de ser antes da hora de saída");
      return;
    }
    // Ao criar (não ao editar): impede escolher um vendedor que já tem
    // escala neste dia — a lista já o marca como indisponível, isto é a
    // segunda camada, para o caso de chegar aqui de outra forma.
    if (!form.id) {
      const already = (schedulesByDay.get(form.work_date) || []).find(
        (e) => e.seller_id === form.seller_id,
      );
      if (already) {
        toast.error(
          `${already.seller_name} já tem uma escala neste dia (${already.start_time.slice(0, 5)}-${already.end_time.slice(0, 5)}). Edite essa escala em vez de criar outra.`,
        );
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        seller_id: form.seller_id,
        work_date: form.work_date,
        start_time: form.start_time,
        end_time: form.end_time,
        note: form.note.trim() || null,
        color: form.color || colorForSeller(form.seller_id),
      };
      if (form.id) {
        await api.patch("/supplier-seller-schedule/" + form.id, payload);
      } else {
        await api.post("/supplier-seller-schedule", payload);
      }
      toast.success("Escala guardada");
      setModalOpen(false);
      load();
    } catch (e: any) {
      toast.error(e.message || "Erro ao guardar escala");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form.id) return;
    setDeleting(true);
    try {
      await api.delete("/supplier-seller-schedule/" + form.id);
      toast.success("Escala removida");
      setModalOpen(false);
      load();
    } catch (e: any) {
      toast.error(e.message || "Erro ao remover escala");
    } finally {
      setDeleting(false);
    }
  };

  const monthLabel = format(currentMonth, "MMMM 'de' yyyy", { locale: pt });

  // Escala de uma data já passada é histórico — só consulta, sem editar/remover.
  const isPastEntry = form.work_date
    ? isBefore(
        startOfDay(new Date(form.work_date + "T00:00:00")),
        startOfDay(new Date()),
      )
    : false;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold font-heading flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-primary" /> Escalas
          </h1>
          <p className="text-sm text-muted-foreground">
            Defina os turnos agendados dos vendedores de cada loja.
          </p>
        </div>
        {stores.length > 1 && (
          <div className="w-56">
            <Select value={storeId} onValueChange={setStoreId}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar loja" />
              </SelectTrigger>
              <SelectContent>
                {stores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {!storeId ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Crie primeiro uma loja em "Lojas".
          </CardContent>
        </Card>
      ) : sellers.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Sem vendedores activos nesta loja.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h2 className="text-lg font-heading font-bold capitalize min-w-[180px]">
                  {monthLabel}
                </h2>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentMonth(new Date())}
              >
                <CalendarCheck2 className="h-4 w-4 mr-1.5" /> Hoje
              </Button>
            </div>

            {loading ? (
              <div className="py-16 text-center text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin inline mr-2" />A
                carregar…
              </div>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                <div className="grid grid-cols-7 bg-muted/50">
                  {WEEKDAYS.map((d) => (
                    <div
                      key={d}
                      className="text-center text-xs font-medium text-muted-foreground py-2 border-b"
                    >
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {days.map((day) => {
                    const key = format(day, "yyyy-MM-dd");
                    const inMonth = isSameMonth(day, currentMonth);
                    const isPast = isBefore(
                      startOfDay(day),
                      startOfDay(new Date()),
                    );
                    const entries = schedulesByDay.get(key) || [];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => openNewFor(day)}
                        className={`min-h-[96px] border-b border-r p-1.5 text-left align-top transition-colors ${isPast ? "cursor-default" : "hover:bg-accent/40"} ${inMonth ? "" : "bg-muted/20"}`}
                      >
                        <div
                          className={`text-xs mb-1 ${isToday(day) ? "inline-flex items-center justify-center h-5 w-5 rounded-full bg-primary text-primary-foreground font-bold" : inMonth ? (isPast ? "text-muted-foreground/60" : "text-foreground") : "text-muted-foreground/50"}`}
                        >
                          {format(day, "d")}
                        </div>
                        <div className="space-y-1">
                          {entries.map((entry) => (
                            <div
                              key={entry.id}
                              role="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(entry);
                              }}
                              className="text-[10px] font-medium text-white rounded px-1.5 py-0.5 truncate"
                              style={{
                                backgroundColor:
                                  entry.color ||
                                  colorForSeller(entry.seller_id),
                              }}
                              title={`${entry.seller_name} · ${entry.start_time.slice(0, 5)}-${entry.end_time.slice(0, 5)}`}
                            >
                              {entry.seller_name}
                            </div>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {form.id
                ? isPastEntry
                  ? "Escala (histórico)"
                  : "Editar Escala"
                : "Nova Escala"}
            </DialogTitle>
          </DialogHeader>
          {isPastEntry && (
            <p className="text-xs bg-muted text-muted-foreground rounded-md px-3 py-2">
              Esta escala já passou e não pode ser alterada nem removida — só
              consulta.
            </p>
          )}
          <div className="space-y-3">
            <div>
              <Label>Selecione o vendedor *</Label>
              <Select
                value={form.seller_id}
                onValueChange={handleSellerChange}
                disabled={isPastEntry}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar vendedor" />
                </SelectTrigger>
                <SelectContent>
                  {sellers.map((s) => {
                    // Só ao criar (form.id vazio) — impede escolher alguém que
                    // já tem escala neste dia, em vez de substituir em
                    // silêncio (era o que acontecia antes).
                    const existing = !form.id
                      ? (schedulesByDay.get(form.work_date) || []).find(
                          (e) => e.seller_id === s.id,
                        )
                      : undefined;
                    return (
                      <SelectItem key={s.id} value={s.id} disabled={!!existing}>
                        {s.full_name}
                        {existing &&
                          ` — já escalado (${existing.start_time.slice(0, 5)}-${existing.end_time.slice(0, 5)})`}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Data *</Label>
              <Input
                type="date"
                value={form.work_date}
                readOnly
                disabled
                className="disabled:opacity-100 disabled:cursor-not-allowed bg-muted"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Definida pelo dia seleccionado no calendário.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Hora de entrada *</Label>
                <Input
                  type="time"
                  value={form.start_time}
                  onChange={(e) =>
                    setForm({ ...form, start_time: e.target.value })
                  }
                  disabled={isPastEntry}
                />
              </div>
              <div>
                <Label>Hora de saída *</Label>
                <Input
                  type="time"
                  value={form.end_time}
                  onChange={(e) =>
                    setForm({ ...form, end_time: e.target.value })
                  }
                  disabled={isPastEntry}
                />
              </div>
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea
                rows={2}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Ex: Cobertura de fim-de-semana"
                disabled={isPastEntry}
              />
            </div>
            <div>
              <Label>Cor do vendedor</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.color || "#3B82F6"}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                  disabled={isPastEntry}
                  className="h-9 w-14 rounded border cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                />
                <span className="text-xs text-muted-foreground font-mono">
                  {form.color || "#3B82F6"}
                </span>
              </div>
            </div>
          </div>
          <DialogFooter className="flex items-center sm:justify-between">
            {form.id && !isPastEntry ? (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={remove}
                disabled={deleting || saving}
              >
                {deleting ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4 mr-1.5" />
                )}
                Remover
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setModalOpen(false)}
                disabled={saving || deleting}
              >
                {isPastEntry ? "Fechar" : "Cancelar"}
              </Button>
              {!isPastEntry && (
                <Button onClick={save} disabled={saving || deleting}>
                  {saving && (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  )}
                  Guardar
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default FornecedorEscalas;
