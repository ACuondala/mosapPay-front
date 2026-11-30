import { useEffect, useMemo, useState } from "react";
import { Crown, Lock, Pencil, Plus, Save, ShieldCheck, Trash2, Undo2, Users } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  groupByModule,
  useCreateRole,
  useDeleteRole,
  usePermissions,
  useRoles,
  useSyncRolePermissions,
  useUpdateRole,
} from "@/hooks/useRoles";
import type { ApiRole } from "@/integrations/api/auth";
import { getErrorMessage } from "@/integrations/api/client";
import { cn } from "@/lib/utils";

const NO_BASE_ROLE = "none";

const roleLabel = (role: ApiRole) => role.description || role.name;
const permissionIdsOf = (role: ApiRole | undefined) => new Set((role?.permissions ?? []).map((p) => p.id));

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((id) => b.has(id));

const showError = (title: string, err: unknown) =>
  toast({ title, description: getErrorMessage(err), variant: "destructive" });

/**
 * Perfis & Permissões (RBAC): cada perfil tem um conjunto de permissões
 * "{módulo}.{ação}". A API define o catálogo, valida e aplica as regras; esta
 * página só edita.
 */
const Perfis = () => {
  const { isAdmin } = useAuth();
  const { data: roles, isLoading: rolesLoading, isError: rolesError } = useRoles();
  const { data: permissions, isLoading: permissionsLoading, isError: permissionsError } = usePermissions();

  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const syncPermissions = useSyncRolePermissions();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const [roleDialog, setRoleDialog] = useState<{ mode: "create" | "rename"; description: string; baseRoleId: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const modules = useMemo(() => groupByModule(permissions ?? []), [permissions]);
  const selected = roles?.find((r) => r.id === selectedId) ?? roles?.[0];
  const saved = useMemo(() => permissionIdsOf(selected), [selected]);
  const dirty = !sameSet(draft, saved);

  // Criar, alterar e eliminar perfis é exclusivo do administrador.
  const canCreate = isAdmin;
  const canUpdate = isAdmin;
  const canDelete = isAdmin;
  const editable = !!selected && canUpdate && !selected.is_super_admin;

  // Ao mudar de perfil, ou quando a API devolve o perfil atualizado, o rascunho
  // volta a ser o que está gravado.
  useEffect(() => {
    setDraft(permissionIdsOf(selected));
  }, [selected]);

  const selectRole = (id: string) => {
    if (id === selected?.id) return;
    if (dirty) setPendingSelection(id);
    else setSelectedId(id);
  };

  const toggle = (ids: string[], checked: boolean) => {
    setDraft((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });
  };

  const save = () => {
    if (!selected) return;
    syncPermissions.mutate(
      { id: selected.id, permissions: [...draft] },
      {
        onSuccess: () => toast({ title: "Permissões guardadas", description: roleLabel(selected) }),
        onError: (err) => showError("Erro ao guardar as permissões", err),
      },
    );
  };

  const submitRoleDialog = () => {
    if (!roleDialog) return;
    const description = roleDialog.description.trim();

    if (roleDialog.mode === "create") {
      const base = roles?.find((r) => r.id === roleDialog.baseRoleId);
      createRole.mutate(
        { description, permissions: base ? [...permissionIdsOf(base)] : [] },
        {
          onSuccess: (role) => {
            setRoleDialog(null);
            setSelectedId(role.id);
            toast({ title: "Perfil criado", description: roleLabel(role) });
          },
          onError: (err) => showError("Erro ao criar o perfil", err),
        },
      );
    } else if (selected) {
      updateRole.mutate(
        { id: selected.id, description },
        {
          onSuccess: (role) => {
            setRoleDialog(null);
            toast({ title: "Perfil renomeado", description: roleLabel(role) });
          },
          onError: (err) => showError("Erro ao renomear o perfil", err),
        },
      );
    }
  };

  const removeSelected = () => {
    if (!selected) return;
    deleteRole.mutate(selected.id, {
      onSuccess: () => {
        setConfirmDelete(false);
        setSelectedId(null);
        toast({ title: "Perfil eliminado", description: roleLabel(selected) });
      },
      onError: (err) => {
        setConfirmDelete(false);
        showError("Não foi possível eliminar o perfil", err);
      },
    });
  };

  const header = (
    <PageHeader
      title="Perfis & Permissões"
      description="Controlo de acesso por perfis: cada perfil reúne as permissões que os seus utilizadores têm."
      icon={ShieldCheck}
      actions={
        canCreate && (
          <Button onClick={() => setRoleDialog({ mode: "create", description: "", baseRoleId: NO_BASE_ROLE })}>
            <Plus /> Novo perfil
          </Button>
        )
      }
    />
  );

  if (rolesError || permissionsError) {
    return (
      <div>
        {header}
        <p className="text-destructive text-sm">Não foi possível carregar os perfis. Tente novamente.</p>
      </div>
    );
  }

  if (rolesLoading || permissionsLoading || !roles || !permissions || !selected) {
    return (
      <div>
        {header}
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }

  const grantedCount = selected.is_super_admin ? permissions.length : draft.size;

  return (
    <div>
      {header}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr] items-start">
        {/* Perfis */}
        <nav aria-label="Perfis" className="card-surface !p-2 space-y-1 lg:sticky lg:top-20">
          {roles.map((role) => {
            const active = role.id === selected.id;
            const count = role.is_super_admin ? permissions.length : role.permissions?.length ?? 0;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => selectRole(role.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "w-full text-left rounded-xl px-3 py-2.5 transition-colors",
                  active ? "bg-primary/10 ring-1 ring-inset ring-primary/25" : "hover:bg-accent/60",
                )}
              >
                <div className="flex items-center gap-2">
                  {role.is_super_admin ? (
                    <Crown className="h-4 w-4 text-[hsl(28_92%_38%)] flex-shrink-0" />
                  ) : role.is_system ? (
                    <Lock className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                  ) : null}
                  <span className={cn("text-sm truncate", active ? "font-semibold text-primary" : "font-medium")}>
                    {roleLabel(role)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" /> {role.users_count ?? 0}
                  </span>
                  <span>
                    {count}/{permissions.length} permissões
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Editor do perfil */}
        <section className="card-surface !p-0 overflow-hidden" aria-label={`Permissões de ${roleLabel(selected)}`}>
          <div className="flex flex-col gap-3 border-b border-border p-4 md:p-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold truncate">{roleLabel(selected)}</h2>
                {selected.is_super_admin && <Badge variant="accent">Super-admin</Badge>}
                {selected.is_system && !selected.is_super_admin && <Badge variant="info">Sistema</Badge>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                <code className="font-mono">{selected.name}</code> · {selected.users_count ?? 0} utilizador(es) ·{" "}
                {grantedCount} de {permissions.length} permissões
              </p>
            </div>
            <div className="flex gap-2">
              {canUpdate && !selected.is_super_admin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRoleDialog({ mode: "rename", description: roleLabel(selected), baseRoleId: NO_BASE_ROLE })}
                >
                  <Pencil /> Renomear
                </Button>
              )}
              {canDelete && !selected.is_system && (
                <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 /> Eliminar
                </Button>
              )}
            </div>
          </div>

          {!selected.is_super_admin && !canUpdate && (
            <p className="mx-4 md:mx-5 mt-4 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
              Só de leitura: não tem permissão para alterar perfis.
            </p>
          )}

          <div className="grid gap-3 p-4 md:p-5 sm:grid-cols-2 2xl:grid-cols-3">
            {modules.map((mod) => {
              const ids = mod.permissions.map((p) => p.id);
              const granted = selected.is_super_admin ? ids.length : ids.filter((id) => draft.has(id)).length;
              const all = granted === ids.length;
              return (
                <fieldset key={mod.module} className="rounded-xl border border-border bg-muted/30 p-3">
                  <legend className="sr-only">{mod.label}</legend>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-semibold font-heading">{mod.label}</span>
                    <div className="flex items-center gap-2">
                      <span className={cn("num text-[11px] font-semibold", granted ? "text-primary" : "text-muted-foreground")}>
                        {granted}/{ids.length}
                      </span>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => toggle(ids, !all)}
                          className="text-[11px] font-medium text-primary hover:underline"
                        >
                          {all ? "Limpar" : "Todas"}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {mod.permissions.map((permission) => {
                      const inputId = `perm-${permission.id}`;
                      return (
                        <div key={permission.id} className="flex items-center gap-2">
                          <Checkbox
                            id={inputId}
                            checked={selected.is_super_admin || draft.has(permission.id)}
                            disabled={!editable}
                            onCheckedChange={(checked) => toggle([permission.id], checked === true)}
                          />
                          <Label htmlFor={inputId} className="text-sm font-normal cursor-pointer">
                            {permission.action_label ?? permission.action}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>

          {editable && dirty && (
            <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-border bg-background/85 px-4 py-3 backdrop-blur-xl md:px-5">
              <span className="text-xs text-muted-foreground">Alterações por guardar</span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setDraft(saved)} disabled={syncPermissions.isPending}>
                  <Undo2 /> Descartar
                </Button>
                <Button size="sm" onClick={save} disabled={syncPermissions.isPending}>
                  <Save /> {syncPermissions.isPending ? "A guardar…" : "Guardar"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Criar / renomear */}
      <Dialog open={!!roleDialog} onOpenChange={(open) => !open && setRoleDialog(null)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitRoleDialog();
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>{roleDialog?.mode === "create" ? "Novo perfil" : "Renomear perfil"}</DialogTitle>
              <DialogDescription>
                {roleDialog?.mode === "create"
                  ? "Crie o perfil e depois ajuste as permissões."
                  : "O identificador técnico do perfil não muda."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="role-description">Nome do perfil</Label>
              <Input
                id="role-description"
                autoFocus
                value={roleDialog?.description ?? ""}
                onChange={(e) => setRoleDialog((d) => (d ? { ...d, description: e.target.value } : d))}
                placeholder="Ex.: Supervisor Provincial"
              />
            </div>
            {roleDialog?.mode === "create" && (
              <div className="space-y-2">
                <Label>Copiar permissões de</Label>
                <Select
                  value={roleDialog.baseRoleId}
                  onValueChange={(baseRoleId) => setRoleDialog((d) => (d ? { ...d, baseRoleId } : d))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_BASE_ROLE}>Nenhum (começar sem permissões)</SelectItem>
                    {roles
                      .filter((r) => !r.is_super_admin)
                      .map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {roleLabel(r)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setRoleDialog(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createRole.isPending || updateRole.isPending}>
                {roleDialog?.mode === "create" ? "Criar perfil" : "Guardar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Eliminar */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar o perfil «{roleLabel(selected)}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Só é possível eliminar perfis sem utilizadores.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                removeSelected();
              }}
              disabled={deleteRole.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Mudar de perfil com alterações por guardar */}
      <AlertDialog open={!!pendingSelection} onOpenChange={(open) => !open && setPendingSelection(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar as alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              As permissões de «{roleLabel(selected)}» têm alterações por guardar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar a editar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setSelectedId(pendingSelection);
                setPendingSelection(null);
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Perfis;
