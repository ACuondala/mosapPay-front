import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, Loader2, MapPin, Plus, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { lookupsApi } from "@/integrations/api/lookups";
import { farmersApi } from "@/integrations/api/farmers";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { STORE_STATUSES, STATUS_LABELS, type ApiSupplierStore, type StoreStatus } from "@/integrations/api/suppliers";
import { ConfirmDialog, Field, SearchBox, StatusBadge } from "./shared";
import { orNull } from "./keys";
import type { CatalogSource } from "./catalogSource";
import { usePagedList } from "./usePagedList";
import ListPager from "@/components/ListPager";

const empty = { name: "", province_id: "", municipality_id: "", address: "", phone: "", manager_name: "", manager_phone: "", status: "ativo" as StoreStatus };

/** Lojas: só leitura no backoffice; no portal o fornecedor cria e altera. */
export default function SupplierStoresTab({ source }: { source: CatalogSource }) {
  const qc = useQueryClient();
  const canEdit = !!source.saveStore;
  const list = usePagedList([...source.key, "stores"], source.storesPage);
  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = list.query;
  const stores = data?.data ?? [];
  const [editing, setEditing] = useState<ApiSupplierStore | null | undefined>(undefined);
  const [toDelete, setToDelete] = useState<ApiSupplierStore | null>(null);

  const remove = useMutation({
    mutationFn: (store: ApiSupplierStore) => source.removeStore!(store.id),
    onSuccess: () => {
      toast.success("Loja eliminada");
      qc.invalidateQueries({ queryKey: source.key });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
    onSettled: () => setToDelete(null),
  });

  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} title="Não foi possível carregar as lojas" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Procurar loja" />
        {canEdit && <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1 h-4 w-4" /> Nova loja</Button>}
      </div>
      {source.readOnlyReason && <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">{source.readOnlyReason}</p>}

      {!data?.meta.total && !list.term ? (
        <EmptyState icon={Store} title="Sem lojas" description={canEdit ? "As lojas agrupam os terminais POS por local de venda." : "As lojas são registadas pelo próprio fornecedor, no portal do fornecedor."} size="sm" />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Loja</TableHead>
                <TableHead>Localização</TableHead>
                <TableHead className="hidden md:table-cell">Responsável</TableHead>
                <TableHead className="text-center">POS</TableHead>
                <TableHead>Estado</TableHead>
                {canEdit && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {stores.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <div className="font-medium">{s.name}</div>
                    {s.phone && <div className="text-xs text-muted-foreground">{s.phone}</div>}
                  </TableCell>
                  <TableCell className="text-sm">
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3 text-muted-foreground" />{s.municipality?.name}, {s.municipality?.province?.name}</span>
                    {s.address && <div className="max-w-[220px] truncate text-xs text-muted-foreground">{s.address}</div>}
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">
                    {s.manager_name ?? "—"}
                    {s.manager_phone && <div className="text-xs text-muted-foreground">{s.manager_phone}</div>}
                  </TableCell>
                  <TableCell className="text-center">{s.pos_count ?? 0}</TableCell>
                  <TableCell><StatusBadge status={s.status} /></TableCell>
                  {canEdit && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Editar loja" onClick={() => setEditing(s)}><Edit2 className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Eliminar loja" onClick={() => setToDelete(s)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {stores.length === 0 && (
                <TableRow><TableCell colSpan={canEdit ? 6 : 5} className="py-6 text-center text-sm text-muted-foreground">Nada corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      )}

      {canEdit && <StoreDialog source={source} store={editing} onClose={() => setEditing(undefined)} />}
      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar a loja?"
        description={toDelete ? `"${toDelete.name}" será eliminada. Os terminais POS desta loja ficam sem loja.` : ""}
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

/** store: undefined = fechado; null = nova loja. */
function StoreDialog({ source, store, onClose }: { source: CatalogSource; store: ApiSupplierStore | null | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const open = store !== undefined;
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: provinces = [] } = useQuery({ queryKey: ["lookups", "provinces"], queryFn: lookupsApi.provinces, staleTime: 10 * 60_000, enabled: open });
  const { data: municipalities = [] } = useQuery({
    queryKey: ["lookups", "municipalities", form.province_id],
    queryFn: () => farmersApi.municipalities(form.province_id),
    enabled: open && !!form.province_id,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(store ? {
      name: store.name,
      province_id: store.municipality?.province_id ?? "",
      municipality_id: store.municipality?.id ?? "",
      address: store.address ?? "",
      phone: store.phone ?? "",
      manager_name: store.manager_name ?? "",
      manager_phone: store.manager_phone ?? "",
      status: store.status,
    } : empty);
  }, [open, store]);

  const set = (field: keyof typeof empty, value: string) => {
    setForm((f) => ({ ...f, [field]: value, ...(field === "province_id" ? { municipality_id: "" } : {}) }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const save = useMutation({
    mutationFn: () => source.saveStore!({
      name: form.name,
      municipality_id: form.municipality_id,
      address: orNull(form.address),
      phone: orNull(form.phone),
      manager_name: orNull(form.manager_name),
      manager_phone: orNull(form.manager_phone),
      status: form.status,
    }, store?.id),
    onSuccess: () => {
      toast.success(store ? "Loja atualizada" : "Loja criada");
      qc.invalidateQueries({ queryKey: source.key });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const canSave = !!form.name.trim() && !!form.municipality_id && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{store ? "Editar loja" : "Nova loja"}</DialogTitle></DialogHeader>
        <form id="store-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" required error={errors.name} className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={255} />
          </Field>
          <Field label="Província" required>
            <Select value={form.province_id} onValueChange={(v) => set("province_id", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{provinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Município" required error={errors.municipality_id}>
            <Select value={form.municipality_id} onValueChange={(v) => set("municipality_id", v)} disabled={!form.province_id}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{municipalities.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Morada" error={errors.address} className="sm:col-span-2">
            <Textarea rows={2} value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={1000} />
          </Field>
          <Field label="Telefone da loja" error={errors.phone}>
            <Input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Estado" error={errors.status}>
            <Select value={form.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{STORE_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Responsável" error={errors.manager_name}>
            <Input value={form.manager_name} onChange={(e) => set("manager_name", e.target.value)} maxLength={255} />
          </Field>
          <Field label="Telefone do responsável" error={errors.manager_phone}>
            <Input type="tel" value={form.manager_phone} onChange={(e) => set("manager_phone", e.target.value)} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="store-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
