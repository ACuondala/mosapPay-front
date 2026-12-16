import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { lookupsApi } from "@/integrations/api/lookups";
import { farmersApi } from "@/integrations/api/farmers";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { suppliersApi, type ApiSupplier, type SupplierPayload } from "@/integrations/api/suppliers";
import { Field } from "./shared";
import { SUPPLIERS_KEY, orNull } from "./keys";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null: novo fornecedor. */
  supplier: ApiSupplier | null;
  onSaved?: (supplier: ApiSupplier) => void;
}

const empty = { name: "", contact_name: "", nif: "", shortcode: "", email: "", phone: "", address: "", province_id: "", municipality_id: "" };

/**
 * Registo e edição do fornecedor. A API normaliza (NIF, código, e-mail,
 * telefone), valida e junta a província da sede à cobertura.
 */
export default function SupplierFormDialog({ open, onOpenChange, supplier, onSaved }: Props) {
  const qc = useQueryClient();
  const [form, setForm] = useState(empty);
  const [coverage, setCoverage] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: provinces = [] } = useQuery({ queryKey: ["lookups", "provinces"], queryFn: lookupsApi.provinces, staleTime: 10 * 60_000 });
  const { data: municipalities = [], isFetching: loadingMunicipalities } = useQuery({
    queryKey: ["lookups", "municipalities", form.province_id],
    queryFn: () => farmersApi.municipalities(form.province_id),
    enabled: !!form.province_id,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(supplier ? {
      name: supplier.name,
      contact_name: supplier.contact_name ?? "",
      nif: supplier.nif ?? "",
      shortcode: supplier.shortcode ?? "",
      email: supplier.email ?? "",
      phone: supplier.phone ?? "",
      address: supplier.address ?? "",
      province_id: supplier.municipality?.province_id ?? "",
      municipality_id: supplier.municipality?.id ?? "",
    } : empty);
    setCoverage(new Set((supplier?.provinces ?? []).map((p) => p.id)));
  }, [open, supplier]);

  const set = (field: keyof typeof empty, value: string) => {
    setForm((f) => ({ ...f, [field]: value, ...(field === "province_id" ? { municipality_id: "" } : {}) }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const toggleCoverage = (id: string) => setCoverage((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const mutation = useMutation({
    mutationFn: () => {
      const payload: SupplierPayload = {
        name: form.name,
        contact_name: orNull(form.contact_name),
        municipality_id: form.municipality_id,
        nif: orNull(form.nif),
        shortcode: orNull(form.shortcode),
        email: orNull(form.email),
        phone: orNull(form.phone),
        address: orNull(form.address),
        provinces: [...coverage],
      };
      return supplier ? suppliersApi.update(supplier.id, payload) : suppliersApi.create(payload);
    },
    onSuccess: (saved) => {
      toast.success(supplier ? "Fornecedor atualizado" : "Fornecedor registado — fica pendente até ser aprovado");
      qc.invalidateQueries({ queryKey: SUPPLIERS_KEY });
      onSaved?.(saved);
      onOpenChange(false);
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  // A província da sede está sempre na cobertura (a API junta-a).
  const hqProvince = form.province_id;
  const canSave = form.name.trim().length >= 2 && !!form.municipality_id && !mutation.isPending;
  const sortedProvinces = useMemo(() => [...provinces].sort((a, b) => a.name.localeCompare(b.name, "pt")), [provinces]);

  return (
    <Dialog open={open} onOpenChange={(o) => !mutation.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{supplier ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle>
          <DialogDescription>
            {supplier ? "Altere os dados da empresa." : "A empresa fica pendente até ser aprovada."}
          </DialogDescription>
        </DialogHeader>

        <form id="supplier-form" onSubmit={(e) => { e.preventDefault(); if (canSave) mutation.mutate(); }} className="space-y-5">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da empresa" required error={errors.name} className="sm:col-span-2">
              <Input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={255} autoFocus />
            </Field>
            <Field label="Responsável" error={errors.contact_name} className="sm:col-span-2">
              <Input value={form.contact_name} onChange={(e) => set("contact_name", e.target.value)} maxLength={255} placeholder="Nome da pessoa de contacto" />
            </Field>
            <Field label="NIF" error={errors.nif} hint="NIF empresarial, 10 dígitos">
              <Input value={form.nif} onChange={(e) => set("nif", e.target.value)} inputMode="numeric" maxLength={14} placeholder="5417179361" />
            </Field>
            <Field label="Código curto" error={errors.shortcode} hint="Opcional. Ex.: AGROHB">
              <Input value={form.shortcode} onChange={(e) => set("shortcode", e.target.value.toUpperCase())} maxLength={20} />
            </Field>
            <Field label="E-mail" error={errors.email}>
              <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} maxLength={255} />
            </Field>
            <Field label="Telefone" error={errors.phone}>
              <Input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+244 923 456 789" />
            </Field>
          </section>

          <section className="space-y-4 rounded-xl border p-4">
            <p className="text-sm font-medium">Sede</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Província" required>
                <Select value={form.province_id} onValueChange={(v) => set("province_id", v)}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {sortedProvinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Município" required error={errors.municipality_id}>
                <Select value={form.municipality_id} onValueChange={(v) => set("municipality_id", v)} disabled={!form.province_id || loadingMunicipalities}>
                  <SelectTrigger><SelectValue placeholder={form.province_id ? "Selecione" : "Escolha a província"} /></SelectTrigger>
                  <SelectContent>
                    {municipalities.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Morada" error={errors.address} className="sm:col-span-2">
                <Textarea value={form.address} onChange={(e) => set("address", e.target.value)} rows={2} maxLength={1000} />
              </Field>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <p className="text-sm font-medium">Zona de atuação</p>
              <p className="text-xs text-muted-foreground">Províncias onde vende. A província da sede está sempre incluída.</p>
            </div>
            {errors.provinces && <p className="text-xs text-destructive">{errors.provinces}</p>}
            <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto rounded-xl border p-3 sm:grid-cols-3">
              {sortedProvinces.map((p) => {
                const isHq = p.id === hqProvince;
                return (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={isHq || coverage.has(p.id)} disabled={isHq} onCheckedChange={() => toggleCoverage(p.id)} />
                    <span className="truncate">{p.name}</span>
                    {isHq && <span className="text-[10px] text-muted-foreground">(sede)</span>}
                  </label>
                );
              })}
            </div>
          </section>
        </form>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button>
          <Button type="submit" form="supplier-form" disabled={!canSave}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {supplier ? "Guardar" : "Registar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
