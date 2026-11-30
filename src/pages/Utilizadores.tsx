import { useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Pencil,
  Search,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from "lucide-react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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
import { getErrorMessage } from "@/integrations/api/client";
import type { ApiUser } from "@/integrations/api/auth";
import { lookupsApi } from "@/integrations/api/lookups";
import { usersApi } from "@/integrations/api/users";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import UserFormDialog from "@/components/users/UserFormDialog";

const PAGE_SIZE = 10;
const ALL_ROLES = "all";
type StatusFilter = "all" | "active" | "inactive";
/** Províncias mostradas por linha; as restantes ficam no "+N". */
const VISIBLE_PROVINCES = 2;

/**
 * Colunas da lista a partir de xl; abaixo disso cada utilizador é um cartão
 * compacto (com a barra lateral aberta, lg não tem largura para cinco colunas).
 */
const ROW_GRID = "xl:grid xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,2fr)_7rem_5.5rem] xl:items-center xl:gap-4";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "short", year: "numeric" });
}

/** Províncias (com "todas as ECAs") e ECAs atribuídas individualmente. */
const AccessSummary = ({ user }: { user: ApiUser }) => {
  const provinces = user.provinces ?? [];
  const ecas = user.ecas ?? [];

  if (provinces.length === 0) {
    return <span className="text-xs text-muted-foreground italic">Sem acesso a províncias</span>;
  }

  const visible = provinces.slice(0, VISIBLE_PROVINCES);
  const hidden = provinces.slice(VISIBLE_PROVINCES);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {visible.map((p) => (
        <Badge key={p.id} variant="outline" className="font-normal gap-1">
          <MapPin className="h-3 w-3 text-muted-foreground" />
          {p.name}
          {p.all_ecas && <span className="text-muted-foreground">· todas as ECAs</span>}
        </Badge>
      ))}
      {hidden.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="secondary" className="font-normal cursor-default">+{hidden.length}</Badge>
          </TooltipTrigger>
          <TooltipContent>{hidden.map((p) => p.name).join(", ")}</TooltipContent>
        </Tooltip>
      )}
      {ecas.map((e) => (
        <Badge key={e.id} className="font-normal bg-accent text-accent-foreground hover:bg-accent">
          {e.name}
        </Badge>
      ))}
    </div>
  );
};

const RowsSkeleton = () => (
  <>
    {Array.from({ length: 5 }).map((_, i) => (
      <div key={i} className={cn("px-4 py-3.5 space-y-2 xl:space-y-0", ROW_GRID)}>
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
        <Skeleton className="h-5 w-28 rounded-full" />
        <Skeleton className="h-5 w-40 rounded-full" />
        <Skeleton className="hidden xl:block h-4 w-20" />
        <Skeleton className="hidden xl:block h-8 w-16 ml-auto" />
      </div>
    ))}
  </>
);

const Utilizadores = () => {
  const { authUser } = useAuth();
  const [search, setSearch] = useState("");
  const [roleId, setRoleId] = useState(ALL_ROLES);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const hasFilters = !!debouncedSearch || roleId !== ALL_ROLES || status !== "all";

  const usersQuery = useQuery({
    queryKey: ["users", debouncedSearch, roleId, status, page],
    queryFn: () =>
      usersApi.list({
        search: debouncedSearch || undefined,
        role_id: roleId === ALL_ROLES ? undefined : roleId,
        status: status === "all" ? undefined : status,
        page,
        per_page: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
    // A cache é do backend (Redis, invalidada quando os dados mudam): o
    // browser não guarda cópias, para nunca mostrar uma listagem desatualizada.
    staleTime: 0,
    gcTime: 0,
  });

  const rolesQuery = useQuery({ queryKey: ["roles"], queryFn: lookupsApi.roles, staleTime: 0, gcTime: 0 });

  const users = usersQuery.data?.data ?? [];
  const meta = usersQuery.data?.meta;
  const total = meta?.total ?? 0;
  const totalPages = meta?.last_page ?? 1;

  // Criar (editing = null) ou editar (editing = utilizador).
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ApiUser | null>(null);
  const [deactivating, setDeactivating] = useState<ApiUser | null>(null);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (u: ApiUser) => {
    setEditing(u);
    setFormOpen(true);
  };

  const clearFilters = () => {
    setSearch("");
    setRoleId(ALL_ROLES);
    setStatus("all");
    setPage(1);
  };

  const deactivate = useMutation({
    mutationFn: (u: ApiUser) => usersApi.deactivate(u.id),
    onSuccess: (u) => {
      toast({ title: "Utilizador desativado", description: `${u.name} já não consegue entrar. Pode reativá-lo a qualquer momento.` });
      setDeactivating(null);
      usersQuery.refetch();
    },
    onError: (err) => {
      toast({ title: "Não foi possível desativar", description: getErrorMessage(err), variant: "destructive" });
      setDeactivating(null);
    },
  });

  // Reativar não pede confirmação: é reversível e não termina nada.
  const activate = useMutation({
    mutationFn: (u: ApiUser) => usersApi.activate(u.id),
    onSuccess: (u) => {
      toast({ title: "Utilizador reativado", description: `${u.name} já pode voltar a entrar.` });
      usersQuery.refetch();
    },
    onError: (err) => {
      toast({ title: "Não foi possível reativar", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="page-title">Utilizadores</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Contas de acesso, perfis e províncias de cada utilizador.
            </p>
          </div>
          <Button className="gap-2 self-start sm:self-auto" onClick={openCreate}>
            <UserPlus className="h-4 w-4" />
            Novo Utilizador
          </Button>
        </div>

        <Card className="overflow-hidden">
          {/* Filtros */}
          <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por nome ou e-mail..."
                aria-label="Pesquisar utilizadores"
                className="pl-10"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              value={roleId}
              onValueChange={(v) => {
                setRoleId(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-56" aria-label="Filtrar por perfil">
                <SelectValue placeholder="Todos os perfis" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_ROLES}>Todos os perfis</SelectItem>
                {rolesQuery.data?.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.description || role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as StatusFilter);
                setPage(1);
              }}
            >
              <SelectTrigger className="sm:w-44" aria-label="Filtrar por estado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os estados</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="inactive">Desativados</SelectItem>
              </SelectContent>
            </Select>
            {hasFilters && (
              <Button variant="ghost" size="sm" className="gap-1.5 self-start sm:self-auto" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" /> Limpar filtros
              </Button>
            )}
            <div className="sm:ml-auto flex items-center gap-2 text-sm text-muted-foreground">
              {usersQuery.isFetching && !usersQuery.isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <Users className="h-4 w-4" />
              <span>
                <strong className="text-foreground font-semibold">{total}</strong> {total === 1 ? "utilizador" : "utilizadores"}
              </span>
            </div>
          </div>

          {/* Cabeçalho das colunas (só a partir de xl) */}
          <div className={cn("hidden px-4 py-2.5 bg-muted/40 border-b border-border text-xs font-medium uppercase tracking-wider text-muted-foreground", ROW_GRID)}>
            <span>Utilizador</span>
            <span>Perfil</span>
            <span>Acesso</span>
            <span>Criado em</span>
            <span className="text-right">Ações</span>
          </div>

          {usersQuery.isLoading ? (
            <div className="divide-y divide-border">
              <RowsSkeleton />
            </div>
          ) : usersQuery.isError ? (
            <ErrorState
              title="Não foi possível carregar os utilizadores"
              description={getErrorMessage(usersQuery.error)}
              error={usersQuery.error}
              onRetry={() => usersQuery.refetch()}
            />
          ) : users.length === 0 ? (
            hasFilters ? (
              <EmptyState
                icon={Search}
                title="Nenhum utilizador encontrado"
                description={debouncedSearch ? `Nenhum resultado para "${debouncedSearch}" com os filtros atuais.` : "Nenhum utilizador com os filtros atuais."}
                action={{ label: "Limpar filtros", onClick: clearFilters }}
              />
            ) : (
              <EmptyState
                icon={Users}
                title="Nenhum utilizador registado"
                description="Crie o primeiro utilizador; ele recebe por e-mail um link para definir a password."
                action={{ label: "Novo Utilizador", onClick: openCreate }}
              />
            )
          ) : (
            <motion.ul
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className={cn("divide-y divide-border transition-opacity", usersQuery.isFetching && "opacity-60")}
            >
              {users.map((u) => {
                const isSelf = u.id === authUser?.id;
                const inactive = !u.is_active;
                return (
                  <li
                    key={u.id}
                    className={cn("relative px-4 py-3.5 space-y-2.5 xl:space-y-0 hover:bg-muted/30 transition-colors", inactive && "bg-muted/20", ROW_GRID)}
                  >
                    {/* Utilizador */}
                    <div className="flex items-center gap-3 min-w-0 pr-20 xl:pr-0">
                      <div
                        aria-hidden
                        className={cn(
                          "h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold",
                          inactive ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
                        )}
                      >
                        {initials(u.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate flex items-center gap-2">
                          <span className={cn("truncate", inactive && "text-muted-foreground")}>{u.name}</span>
                          {isSelf && <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium text-muted-foreground">Você</Badge>}
                          {inactive && (
                            <Badge
                              variant="outline"
                              className="text-[10px] px-1.5 py-0 font-medium border-destructive/30 bg-destructive/10 text-destructive"
                              title={u.deactivated_at ? `Desativado em ${formatDate(u.deactivated_at)}` : undefined}
                            >
                              Desativado
                            </Badge>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                      </div>
                    </div>

                    {/* Perfil */}
                    <div>
                      {u.role ? (
                        <Badge className="font-medium whitespace-nowrap border-transparent bg-primary/10 text-primary hover:bg-primary/10">
                          {u.role.description || u.role.name}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Sem perfil</span>
                      )}
                    </div>

                    {/* Acesso */}
                    <AccessSummary user={u} />

                    {/* Criado em */}
                    <span className="hidden xl:block text-sm text-muted-foreground">{formatDate(u.created_at)}</span>

                    {/* Ações: canto superior direito no cartão compacto, última coluna na grelha */}
                    <div className="absolute right-3 top-3 flex items-center gap-1 xl:static xl:justify-end">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${u.name}`} onClick={() => openEdit(u)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Editar</TooltipContent>
                      </Tooltip>
                      {inactive ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10"
                              aria-label={`Reativar ${u.name}`}
                              onClick={() => activate.mutate(u)}
                              disabled={activate.isPending}
                            >
                              {activate.isPending && activate.variables?.id === u.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <UserCheck className="h-4 w-4" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Reativar</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {/* span: um botão desativado não dispara o tooltip. */}
                            <span tabIndex={isSelf ? 0 : -1}>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                aria-label={`Desativar ${u.name}`}
                                onClick={() => setDeactivating(u)}
                                disabled={isSelf}
                              >
                                <UserX className="h-4 w-4" />
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>{isSelf ? "Não pode desativar a sua própria conta" : "Desativar"}</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </li>
                );
              })}
            </motion.ul>
          )}

          {/* Paginação */}
          {total > 0 && (
            <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3 text-sm text-muted-foreground">
              <span>
                {meta?.from ?? 0}–{meta?.to ?? 0} de {total} utilizadores
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Página anterior"
                  disabled={page <= 1 || usersQuery.isFetching}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="font-medium text-foreground tabular-nums">
                  {page} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Página seguinte"
                  disabled={page >= totalPages || usersQuery.isFetching}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>

        <UserFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          user={editing}
          onSaved={() => usersQuery.refetch()}
        />

        <AlertDialog open={!!deactivating} onOpenChange={(open) => !open && !deactivate.isPending && setDeactivating(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Desativar {deactivating?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                As sessões abertas terminam e deixa de conseguir entrar. Os dados, o perfil e os acessos mantêm-se, e
                pode reativar a conta a qualquer momento.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deactivate.isPending}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deactivate.isPending}
                onClick={(e) => {
                  // Mantém o diálogo aberto até a API responder.
                  e.preventDefault();
                  if (deactivating) deactivate.mutate(deactivating);
                }}
              >
                {deactivate.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Desativar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
};

export default Utilizadores;
