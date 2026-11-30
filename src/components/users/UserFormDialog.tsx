import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Mail, Save, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import type { ApiUser } from "@/integrations/api/auth";
import { lookupsApi } from "@/integrations/api/lookups";
import { usersApi, type RegisterUserPayload } from "@/integrations/api/users";

interface UserFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sem utilizador: criar. Com utilizador: editar. */
  user?: ApiUser | null;
  onSaved: (user: ApiUser) => void;
}

type FormState = RegisterUserPayload;

function initialState(user?: ApiUser | null): FormState {
  return {
    full_name: user?.name ?? "",
    email: user?.email ?? "",
    role_id: user?.role?.id ?? "",
    provinces: user?.provinces?.map((p) => ({ id: p.id, all_ecas: !!p.all_ecas })) ?? [],
    ecas: user?.ecas?.map((e) => e.id) ?? [],
  };
}

const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="text-xs text-destructive">{message}</p> : null;

const UserFormDialog = ({ open, onOpenChange, user, onSaved }: UserFormDialogProps) => {
  const isEdit = !!user;
  const [form, setForm] = useState<FormState>(() => initialState(user));
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(initialState(user));
      setErrors({});
    }
  }, [open, user]);

  const rolesQuery = useQuery({ queryKey: ["roles"], queryFn: lookupsApi.roles, enabled: open, staleTime: 0, gcTime: 0 });
  const provincesQuery = useQuery({ queryKey: ["provinces"], queryFn: lookupsApi.provinces, enabled: open, staleTime: 0, gcTime: 0 });

  const save = useMutation({
    mutationFn: () => {
      return user ? usersApi.update(user.id, form) : usersApi.create(form);
    },
    onSuccess: (saved) => {
      toast(
        isEdit
          ? { title: "Utilizador alterado", description: saved.name }
          : { title: "Utilizador criado", description: `Foi enviado a ${saved.email} um link para definir a password.` },
      );
      onSaved(saved);
      onOpenChange(false);
    },
    onError: (err) => {
      const fieldErrors = getFieldErrors(err);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) {
        toast({ title: "Não foi possível guardar", description: getErrorMessage(err), variant: "destructive" });
      }
    },
  });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const provinceAccess = (id: string) => form.provinces.find((p) => p.id === id);

  const toggleProvince = (id: string, checked: boolean) => {
    const ecaIds = new Set(provincesQuery.data?.find((p) => p.id === id)?.ecas?.map((e) => e.id));
    setForm((f) => ({
      ...f,
      provinces: checked ? [...f.provinces, { id, all_ecas: false }] : f.provinces.filter((p) => p.id !== id),
      // Desmarcar a província retira também as suas ECAs da seleção.
      ecas: checked ? f.ecas : f.ecas.filter((e) => !ecaIds.has(e)),
    }));
  };

  const setAllEcas = (id: string, allEcas: boolean) => {
    const ecaIds = new Set(provincesQuery.data?.find((p) => p.id === id)?.ecas?.map((e) => e.id));
    setForm((f) => ({
      ...f,
      provinces: f.provinces.map((p) => (p.id === id ? { ...p, all_ecas: allEcas } : p)),
      ecas: allEcas ? f.ecas.filter((e) => !ecaIds.has(e)) : f.ecas,
    }));
  };

  const toggleEca = (id: string, checked: boolean) =>
    set("ecas", checked ? [...form.ecas, id] : form.ecas.filter((e) => e !== id));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{user ? `Editar ${user.name}` : "Novo Utilizador"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Altere os dados, o perfil e os acessos. A password é gerida pelo próprio utilizador."
              : "O utilizador recebe por e-mail um link para definir a sua password."}
          </DialogDescription>
        </DialogHeader>

        <form id="user-form" onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="user-full-name">Nome completo *</Label>
            <Input id="user-full-name" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Nome do utilizador" />
            <FieldError message={errors.full_name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-email">Email *</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="user-email" type="email" className="pl-10" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="email@exemplo.ao" />
            </div>
            <FieldError message={errors.email} />
          </div>

          <div className="space-y-1.5">
            <Label>Perfil *</Label>
            <Select
              value={form.role_id}
              // O Radix Select dentro de um <form> chama onValueChange("") quando as
              // opções chegam depois do valor (perfis da API); isso apagava o perfil
              // ao editar. Um valor vazio nunca é uma escolha do utilizador.
              onValueChange={(v) => v && set("role_id", v)}
              disabled={rolesQuery.isLoading}
            >
              <SelectTrigger aria-label="Perfil">
                <SelectValue placeholder={rolesQuery.isLoading ? "A carregar perfis..." : "Selecione um perfil..."} />
              </SelectTrigger>
              <SelectContent>
                {rolesQuery.data?.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.description || role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.role_id} />
          </div>

          <div className="space-y-1.5">
            <Label>Províncias e ECAs *</Label>
            {provincesQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                <Loader2 className="h-4 w-4 animate-spin" /> A carregar províncias...
              </div>
            ) : provincesQuery.isError ? (
              <p className="text-sm text-destructive">{getErrorMessage(provincesQuery.error)}</p>
            ) : (
              <ScrollArea className="h-56 rounded-md border">
                <div className="p-2 space-y-1">
                  {provincesQuery.data?.map((province) => {
                    const access = provinceAccess(province.id);
                    const ecas = province.ecas ?? [];
                    return (
                      <div key={province.id} className="rounded-md px-2 py-1.5 hover:bg-muted/50">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-sm cursor-pointer">
                            <Checkbox checked={!!access} onCheckedChange={(c) => toggleProvince(province.id, c === true)} />
                            {province.name}
                          </label>
                          {access && (
                            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                              Todas as ECAs
                              <Switch checked={access.all_ecas} onCheckedChange={(c) => setAllEcas(province.id, c)} />
                            </label>
                          )}
                        </div>
                        {access && !access.all_ecas && (
                          <div className="ml-6 mt-1.5 space-y-1">
                            {ecas.length === 0 ? (
                              <p className="text-xs text-muted-foreground italic">Sem ECAs registadas nesta província.</p>
                            ) : (
                              ecas.map((eca) => (
                                <label key={eca.id} className="flex items-center gap-2 text-xs cursor-pointer">
                                  <Checkbox checked={form.ecas.includes(eca.id)} onCheckedChange={(c) => toggleEca(eca.id, c === true)} />
                                  {eca.name}
                                </label>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            )}
            <FieldError message={errors.provinces} />
            <FieldError message={errors.ecas} />
          </div>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="user-form" disabled={save.isPending} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : isEdit ? <Save className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {isEdit ? "Guardar alterações" : "Criar e enviar convite"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default UserFormDialog;
