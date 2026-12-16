import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, Loader2, Lock, Monitor, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { POS_STATUSES, STATUS_LABELS, type ApiSupplierPos, type PosStatus } from "@/integrations/api/suppliers";
import { ConfirmDialog, Field, SearchBox, StatusBadge } from "./shared";
import { orNull } from "./keys";
import type { CatalogSource } from "./catalogSource";
import { usePagedList } from "./usePagedList";
import ListPager from "@/components/ListPager";

const NO_STORE = "none";
const empty = { pos_code: "", label: "", location: "", store_id: NO_STORE, status: "ativo" as PosStatus };

/** Terminais POS: só leitura no backoffice; no portal o fornecedor cria e altera. */
export default function SupplierPosTab({ source }: { source: CatalogSource }) {
  const qc = useQueryClient();
  const canEdit = !!source.savePos;
  const list = usePagedList([...source.key, "pos"], source.posPage);
  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = list.query;
  const terminals = data?.data ?? [];
  const [editing, setEditing] = useState<ApiSupplierPos | null | undefined>(undefined);
  const [toDelete, setToDelete] = useState<ApiSupplierPos | null>(null);

  const remove = useMutation({
    mutationFn: (pos: ApiSupplierPos) => source.removePos!(pos.id),
    onSuccess: () => {
      toast.success("Terminal eliminado");
      qc.invalidateQueries({ queryKey: source.key });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
    onSettled: () => setToDelete(null),
  });

  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} title="Não foi possível carregar os terminais POS" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Procurar terminal" />
        {canEdit && <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1 h-4 w-4" /> Novo terminal</Button>}
      </div>
      {source.readOnlyReason && <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">{source.readOnlyReason}</p>}

      {!data?.meta.total && !list.term ? (
        <EmptyState icon={Monitor} title="Sem terminais POS" description={canEdit ? "Registe os terminais onde vende aos agricultores." : "Os terminais POS são registados pelo próprio fornecedor, no portal do fornecedor."} size="sm" />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Designação</TableHead>
                <TableHead>Loja</TableHead>
                <TableHead>Estado</TableHead>
                {canEdit && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {terminals.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-sm font-medium">{t.pos_code}</TableCell>
                  <TableCell>
                    {t.label ?? "—"}
                    {t.location && <div className="max-w-[220px] truncate text-xs text-muted-foreground">{t.location}</div>}
                  </TableCell>
                  <TableCell className="text-sm">{t.store?.name ?? <span className="text-muted-foreground">Sem loja</span>}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={t.status} />
                      {t.pin_locked_until && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-destructive" title="Bloqueado por PINs errados">
                          <Lock className="h-3 w-3" /> até {format(new Date(t.pin_locked_until), "HH:mm")}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  {canEdit && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Editar terminal" onClick={() => setEditing(t)}><Edit2 className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Eliminar terminal" onClick={() => setToDelete(t)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {terminals.length === 0 && (
                <TableRow><TableCell colSpan={canEdit ? 5 : 4} className="py-6 text-center text-sm text-muted-foreground">Nada corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      )}

      {canEdit && <PosDialog source={source} pos={editing} onClose={() => setEditing(undefined)} />}
      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar o terminal?"
        description={toDelete ? `O terminal ${toDelete.pos_code} será eliminado. Se já tiver turnos de caixa, a API recusa: nesse caso desative-o.` : ""}
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function PosDialog({ source, pos, onClose }: { source: CatalogSource; pos: ApiSupplierPos | null | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const open = pos !== undefined;
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: stores = [] } = useQuery({ queryKey: [...source.key, "stores"], queryFn: source.stores, enabled: open });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(pos ? {
      pos_code: pos.pos_code,
      label: pos.label ?? "",
      location: pos.location ?? "",
      store_id: pos.store?.id ?? NO_STORE,
      status: pos.status,
    } : empty);
  }, [open, pos]);

  const set = (field: keyof typeof empty, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const save = useMutation({
    mutationFn: () => source.savePos!({
      pos_code: form.pos_code,
      label: orNull(form.label),
      location: orNull(form.location),
      store_id: form.store_id === NO_STORE ? null : form.store_id,
      status: form.status,
    }, pos?.id),
    onSuccess: () => {
      toast.success(pos ? "Terminal atualizado" : "Terminal criado");
      qc.invalidateQueries({ queryKey: source.key });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const canSave = !!form.pos_code.trim() && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{pos ? "Editar terminal POS" : "Novo terminal POS"}</DialogTitle></DialogHeader>
        <form id="pos-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }} className="space-y-4">
          <Field label="Código" required error={errors.pos_code} hint="Único. Letras, números, - e _">
            <Input value={form.pos_code} onChange={(e) => set("pos_code", e.target.value.toUpperCase())} maxLength={50} className="font-mono" />
          </Field>
          <Field label="Designação" error={errors.label}>
            <Input value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="Caixa 1" maxLength={255} />
          </Field>
          <Field label="Loja" error={errors.store_id}>
            <Select value={form.store_id} onValueChange={(v) => set("store_id", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_STORE}>Sem loja</SelectItem>
                {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Localização" error={errors.location}>
            <Input value={form.location} onChange={(e) => set("location", e.target.value)} maxLength={1000} />
          </Field>
          <Field label="Estado" error={errors.status} hint={pos?.status === "bloqueado" ? "Ativar limpa o bloqueio por PINs errados." : undefined}>
            <Select value={form.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{POS_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="pos-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
