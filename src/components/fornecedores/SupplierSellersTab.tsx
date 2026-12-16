import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, KeyRound, Loader2, Lock, Plus, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import type { ApiSupplierSeller, SellerPayload } from "@/integrations/api/supplierPortal";
import { Field, SearchBox, StatusBadge } from "./shared";
import type { CatalogSource } from "./catalogSource";
import { usePagedList } from "./usePagedList";
import ListPager from "@/components/ListPager";

const NO_STORE = "none";

/**
 * Vendedores do fornecedor. No backoffice só se veem; no portal a conta do
 * fornecedor cria-os (recebem o acesso por e-mail), muda a loja, o PIN e
 * ativa/desativa.
 */
export default function SupplierSellersTab({ source }: { source: CatalogSource }) {
  const qc = useQueryClient();
  const canEdit = !!source.saveSeller;
  const list = usePagedList([...source.key, "sellers"], source.sellersPage);
  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = list.query;
  const sellers = data?.data ?? [];
  const [editing, setEditing] = useState<ApiSupplierSeller | null | undefined>(undefined);

  const toggle = useMutation({
    mutationFn: (seller: ApiSupplierSeller) => source.saveSeller!({ is_active: !seller.is_active }, seller.id),
    onSuccess: (s) => {
      toast.success(s.is_active ? `${s.name} pode voltar a entrar e vender.` : `${s.name} foi desativado: já não entra nem vende.`);
      qc.invalidateQueries({ queryKey: source.key });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} title="Não foi possível carregar os vendedores" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Procurar vendedor" />
        {canEdit && <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1 h-4 w-4" /> Novo vendedor</Button>}
      </div>
      {source.readOnlyReason && <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">{source.readOnlyReason}</p>}

      {!data?.meta.total && !list.term ? (
        <EmptyState
          icon={UserCog}
          title="Sem vendedores"
          description={canEdit ? "Os vendedores entram no terminal POS com o seu PIN." : "Os vendedores são criados pelo próprio fornecedor, no portal do fornecedor."}
          size="sm"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendedor</TableHead>
                <TableHead>Loja</TableHead>
                <TableHead>Estado</TableHead>
                {canEdit && <TableHead className="w-28" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sellers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-muted-foreground">{s.email}</div>
                  </TableCell>
                  <TableCell className="text-sm">{s.store?.name ?? <span className="text-muted-foreground">Sem loja</span>}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={s.is_active ? "ativo" : "inativo"} />
                      {s.pin_locked && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-destructive" title="Bloqueado por PINs errados">
                          <Lock className="h-3 w-3" /> PIN bloqueado
                        </span>
                      )}
                    </div>
                  </TableCell>
                  {canEdit && (
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Switch
                          checked={s.is_active}
                          disabled={toggle.isPending}
                          onCheckedChange={() => toggle.mutate(s)}
                          aria-label={s.is_active ? `Desativar ${s.name}` : `Ativar ${s.name}`}
                        />
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${s.name}`} onClick={() => setEditing(s)}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {sellers.length === 0 && (
                <TableRow><TableCell colSpan={canEdit ? 4 : 3} className="py-6 text-center text-sm text-muted-foreground">Nada corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      )}

      {canEdit && <SellerDialog source={source} seller={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}

/** seller: undefined = fechado; null = novo vendedor. */
function SellerDialog({ source, seller, onClose }: { source: CatalogSource; seller: ApiSupplierSeller | null | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const open = seller !== undefined;
  const creating = seller === null;
  const [form, setForm] = useState({ name: "", email: "", store_id: NO_STORE, pin: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: stores = [] } = useQuery({ queryKey: [...source.key, "stores"], queryFn: source.stores, enabled: open });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm({ name: seller?.name ?? "", email: seller?.email ?? "", store_id: seller?.store?.id ?? NO_STORE, pin: "" });
  }, [open, seller]);

  const set = (field: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const save = useMutation({
    mutationFn: () => {
      const payload: SellerPayload = { name: form.name, store_id: form.store_id === NO_STORE ? null : form.store_id };
      if (creating) payload.email = form.email;
      if (form.pin) payload.pin = form.pin;
      return source.saveSeller!(payload, seller?.id);
    },
    onSuccess: (s) => {
      toast.success(creating
        ? `Vendedor criado. Enviámos a ${s.email} o link para definir a palavra-passe.`
        : form.pin ? "Vendedor atualizado, com o novo PIN." : "Vendedor atualizado");
      qc.invalidateQueries({ queryKey: source.key });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const pinValid = form.pin === "" ? !creating : /^\d{4,6}$/.test(form.pin);
  const canSave = !!form.name.trim() && (!creating || !!form.email.trim()) && pinValid && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{creating ? "Novo vendedor" : "Editar vendedor"}</DialogTitle>
          {creating && (
            <DialogDescription>
              O vendedor entra no separador "Fornecedor" do login com o seu e-mail e o PIN que definir aqui. Dê-lhe o PIN pessoalmente.
            </DialogDescription>
          )}
        </DialogHeader>
        <form id="seller-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }} className="space-y-4">
          <Field label="Nome" required error={errors.name} htmlFor="seller-name">
            <Input id="seller-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={255} autoComplete="off" />
          </Field>
          <Field label="E-mail" required={creating} error={errors.email} hint={creating ? undefined : "O e-mail não se altera."} htmlFor="seller-email">
            <Input id="seller-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} disabled={!creating} placeholder="vendedor@empresa.ao" autoComplete="off" />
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
          <Field
            label={creating ? "PIN do POS" : "Novo PIN"}
            required={creating}
            error={errors.pin ?? (form.pin && !pinValid ? "O PIN deve ter 4 a 6 dígitos." : undefined)}
            hint={creating ? "4 a 6 dígitos. É a credencial de entrada do vendedor." : "Deixe vazio para manter. Um PIN novo passa a ser a credencial de entrada e desbloqueia o vendedor."}
            htmlFor="seller-pin"
          >
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="seller-pin"
                className="pl-9 font-mono tracking-widest"
                inputMode="numeric"
                type="password"
                autoComplete="new-password"
                maxLength={6}
                value={form.pin}
                onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="seller-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{creating ? "Criar vendedor" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
