import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, isValid } from "date-fns";
import { pt } from "date-fns/locale";
import {
  Building2,
  CalendarDays,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Monitor,
  ShieldCheck,
  Smartphone,
  UserRound,
  X,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { groupByModule } from "@/hooks/useRoles";
import { authApi, type ApiSession, type ApiUser } from "@/integrations/api/auth";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { initialsOf, roleLabel } from "@/lib/userDisplay";
import { cn } from "@/lib/utils";

const SESSIONS_KEY = ["auth", "sessions"] as const;
const TABS = ["dados", "seguranca", "acesso", "sessoes"] as const;
type Tab = (typeof TABS)[number];

const formatDate = (iso: string | null | undefined, pattern = "dd 'de' MMMM yyyy") => {
  if (!iso) return "—";
  const d = new Date(iso);
  return isValid(d) ? format(d, pattern, { locale: pt }) : "—";
};

const ago = (iso: string | null | undefined) => {
  if (!iso) return "nunca";
  const d = new Date(iso);
  return isValid(d) ? formatDistanceToNow(d, { addSuffix: true, locale: pt }) : "—";
};

const SECTIONS: Array<{ id: Tab; label: string; hint: string; icon: typeof UserRound }> = [
  { id: "dados", label: "Dados pessoais", hint: "Nome e e-mail", icon: UserRound },
  { id: "seguranca", label: "Segurança", hint: "Palavra-passe", icon: KeyRound },
  { id: "acesso", label: "Acesso", hint: "Âmbito e permissões", icon: ShieldCheck },
  { id: "sessoes", label: "Sessões", hint: "Dispositivos ligados", icon: Monitor },
];

/**
 * Perfil do utilizador autenticado: dados pessoais, palavra-passe, perfil e
 * âmbito de acesso (só leitura) e sessões abertas noutros dispositivos.
 * Layout de definições: identidade e menu de secções à esquerda, conteúdo à direita.
 */
export default function MeuPerfil() {
  const { authUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "dados";
  const select = (id: Tab) => setParams(id === "dados" ? {} : { tab: id }, { replace: true });

  if (!authUser) {
    return (
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Skeleton className="h-96 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  const current = SECTIONS.find((s) => s.id === tab)!;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 md:mb-6">
        <h1 className="font-heading text-xl font-bold tracking-tight md:text-2xl">O meu perfil</h1>
        <p className="mt-1 text-sm text-muted-foreground">Gerir os seus dados, a segurança da conta e as sessões abertas.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <aside className="space-y-4 lg:sticky lg:top-20">
          <IdentityCard user={authUser} />

          <nav aria-label="Secções do perfil" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
            <ul className="flex gap-2 lg:flex-col lg:gap-1 lg:rounded-2xl lg:border lg:bg-card lg:p-2">
              {SECTIONS.map((s) => {
                const active = s.id === tab;
                return (
                  <li key={s.id} className="flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => select(s.id)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors lg:border-transparent lg:py-2.5",
                        active
                          ? "border-primary/30 bg-primary/10 text-primary"
                          : "bg-card text-foreground hover:bg-muted lg:bg-transparent",
                      )}
                    >
                      <span className={cn(
                        "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors",
                        active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-foreground",
                      )}>
                        <s.icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block whitespace-nowrap text-sm font-medium">{s.label}</span>
                        <span className="hidden text-xs text-muted-foreground lg:block">{s.hint}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <section aria-label={current.label} className="min-w-0">
          {tab === "dados" && <PersonalData user={authUser} />}
          {tab === "seguranca" && <PasswordForm />}
          {tab === "acesso" && <AccessScope user={authUser} />}
          {tab === "sessoes" && <Sessions />}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Identidade                                                          */
/* ------------------------------------------------------------------ */

function IdentityCard({ user }: { user: ApiUser }) {
  const { isAdmin } = useAuth();
  const fullAccess = isAdmin || !!user.role?.is_super_admin;
  const stats = [
    { label: "Províncias", value: fullAccess ? "Todas" : String(user.provinces?.length ?? 0) },
    { label: "ECAs", value: fullAccess ? "Todas" : String(user.ecas?.length ?? 0) },
    { label: "Permissões", value: fullAccess ? "Todas" : String(user.role?.permissions?.length ?? 0) },
  ];

  return (
    <Card className="overflow-hidden rounded-2xl">
      <div className="h-16 bg-gradient-to-br from-primary via-primary/80 to-[hsl(152_34%_18%)]" />
      <CardContent className="px-5 pb-5 pt-0">
        <div className="-mt-9 flex items-end gap-3 lg:flex-col lg:items-center lg:text-center">
          <div className="flex h-[72px] w-[72px] flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-gold text-2xl font-bold text-secondary-foreground shadow-md ring-4 ring-card">
            {initialsOf(user.name || user.email)}
          </div>
          <div className="min-w-0 pb-1 lg:pb-0">
            <h2 className="truncate font-heading text-lg font-semibold leading-tight">{user.name}</h2>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{roleLabel(user.role)}</p>
          </div>
        </div>

        <div className="mt-3 flex justify-start lg:justify-center">
          {user.is_active ? (
            <Badge variant="outline" className="gap-1.5 border-success/40 font-normal text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> Conta ativa
            </Badge>
          ) : (
            <Badge variant="destructive">Conta desativada</Badge>
          )}
        </div>

        <dl className="mt-4 space-y-2.5 border-t pt-4 text-sm">
          <div className="flex items-center gap-2.5">
            <Mail className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
            <dt className="sr-only">E-mail</dt>
            <dd className="truncate" title={user.email}>{user.email}</dd>
          </div>
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
            <dt className="sr-only">Membro desde</dt>
            <dd>Membro desde {formatDate(user.created_at, "MMM 'de' yyyy")}</dd>
          </div>
        </dl>

        <div className="mt-4 grid grid-cols-3 divide-x rounded-xl border bg-muted/30">
          {stats.map((s) => (
            <div key={s.label} className="px-2 py-2.5 text-center">
              <div className="text-sm font-semibold">{s.value}</div>
              <div className="text-[11px] text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Dados pessoais                                                      */
/* ------------------------------------------------------------------ */

function PersonalData({ user }: { user: ApiUser }) {
  const { setSession } = useAuth();
  const [name, setName] = useState(user.name);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => authApi.updateMe({ name }),
    onSuccess: (updated) => {
      setSession(updated);
      setName(updated.name);
      setError(null);
      toast({ title: "Dados atualizados" });
    },
    onError: (err) => setError(getFieldErrors(err).name ?? getErrorMessage(err)),
  });

  const dirty = name.trim().replace(/\s+/g, " ") !== user.name;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (dirty) mutation.mutate();
  };

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle className="text-lg">Dados pessoais</CardTitle>
        <CardDescription>O nome aparece no menu, nos registos que faz e nos relatórios.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="profile-name">Nome completo</Label>
              <Input
                id="profile-name"
                value={name}
                onChange={(e) => { setName(e.target.value); setError(null); }}
                autoComplete="name"
                maxLength={255}
                aria-invalid={!!error}
                aria-describedby={error ? "profile-name-error" : undefined}
                className={cn(error && "border-destructive focus-visible:ring-destructive")}
              />
              {error && <p id="profile-name-error" className="text-xs text-destructive">{error}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-email">E-mail</Label>
              <Input id="profile-email" value={user.email} readOnly disabled className="bg-muted/50" />
              <p className="text-xs text-muted-foreground">Para alterar o e-mail, contacte o administrador.</p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 border-t pt-4">
            <Button type="button" variant="ghost" disabled={!dirty || mutation.isPending} onClick={() => { setName(user.name); setError(null); }}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!dirty || mutation.isPending}>
              {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar alterações
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Segurança                                                           */
/* ------------------------------------------------------------------ */

/** As mesmas regras da API (ChangePasswordRequest), para dar feedback ao escrever. */
const PASSWORD_RULES: Array<{ label: string; test: (p: string) => boolean }> = [
  { label: "Pelo menos 8 caracteres", test: (p) => p.length >= 8 },
  { label: "Letras maiúsculas e minúsculas", test: (p) => /[a-z]/.test(p) && /[A-Z]/.test(p) },
  { label: "Pelo menos um número", test: (p) => /\d/.test(p) },
  { label: "Pelo menos um símbolo", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

const STRENGTH = [
  { label: "Muito fraca", color: "bg-destructive" },
  { label: "Fraca", color: "bg-destructive" },
  { label: "Razoável", color: "bg-warning" },
  { label: "Boa", color: "bg-primary" },
  { label: "Forte", color: "bg-success" },
];

function PasswordInput({
  id, label, value, onChange, error, autoComplete,
}: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          maxLength={72}
          aria-invalid={!!error}
          className={cn("pr-10", error && "border-destructive focus-visible:ring-destructive")}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
          aria-label={visible ? "Esconder palavra-passe" : "Mostrar palavra-passe"}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function PasswordForm() {
  const qc = useQueryClient();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const passed = PASSWORD_RULES.map((r) => r.test(password));
  const score = passed.filter(Boolean).length;
  const strength = STRENGTH[password ? score : 0];
  const matches = confirmation.length > 0 && confirmation === password;
  const differs = password.length > 0 && password !== current;
  const canSubmit = current.length > 0 && score === PASSWORD_RULES.length && matches && differs;

  const mutation = useMutation({
    mutationFn: () => authApi.changePassword({ current_password: current, password, password_confirmation: confirmation }),
    onSuccess: () => {
      setCurrent(""); setPassword(""); setConfirmation(""); setErrors({});
      qc.invalidateQueries({ queryKey: SESSIONS_KEY });
      toast({ title: "Palavra-passe alterada", description: "As sessões noutros dispositivos foram terminadas." });
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(Object.keys(fields).length ? fields : { form: getErrorMessage(err) });
    },
  });

  const clear = (field: string) => setErrors(({ [field]: _removed, form: _form, ...rest }) => rest);

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle className="text-lg">Alterar palavra-passe</CardTitle>
        <CardDescription>Ao alterar, as sessões abertas noutros dispositivos são terminadas.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => { e.preventDefault(); if (canSubmit) mutation.mutate(); }}
          className="grid gap-6 md:grid-cols-[1fr_260px]"
        >
          <div className="space-y-4">
            <PasswordInput id="pw-current" label="Palavra-passe atual" value={current} autoComplete="current-password"
              onChange={(v) => { setCurrent(v); clear("current_password"); }} error={errors.current_password} />
            <PasswordInput id="pw-new" label="Nova palavra-passe" value={password} autoComplete="new-password"
              onChange={(v) => { setPassword(v); clear("password"); }} error={errors.password} />
            {password && (
              <div className="space-y-1">
                <div className="grid grid-cols-4 gap-1" aria-hidden>
                  {PASSWORD_RULES.map((rule, i) => (
                    <span key={rule.label} className={cn("h-1.5 rounded-full transition-colors", i < score ? strength.color : "bg-muted")} />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Força: <span className="font-medium text-foreground">{strength.label}</span></p>
              </div>
            )}
            <PasswordInput id="pw-confirm" label="Confirmar nova palavra-passe" value={confirmation} autoComplete="new-password"
              onChange={(v) => { setConfirmation(v); clear("password_confirmation"); }}
              error={errors.password_confirmation ?? (confirmation && !matches ? "A confirmação não coincide." : undefined)} />
            {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
            <div className="flex justify-end border-t pt-4">
              <Button type="submit" disabled={!canSubmit || mutation.isPending}>
                {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Alterar palavra-passe
              </Button>
            </div>
          </div>

          <div className="h-fit rounded-xl border bg-muted/30 p-4">
            <p className="mb-3 text-sm font-medium">A nova palavra-passe deve ter</p>
            <ul className="space-y-2">
              {PASSWORD_RULES.map((rule, i) => <Rule key={rule.label} ok={passed[i]} label={rule.label} />)}
              <Rule ok={differs} label="Diferente da atual" />
            </ul>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Rule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={cn("flex items-center gap-2 text-xs transition-colors", ok ? "text-success" : "text-muted-foreground")}>
      <span className={cn("flex h-4 w-4 items-center justify-center rounded-full", ok ? "bg-success/15" : "bg-muted")}>
        {ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
      </span>
      {label}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Acesso                                                              */
/* ------------------------------------------------------------------ */

function AccessScope({ user }: { user: ApiUser }) {
  const { isAdmin } = useAuth();
  const role = user.role;
  const fullAccess = isAdmin || !!role?.is_super_admin;
  const modules = useMemo(() => groupByModule(role?.permissions ?? []), [role?.permissions]);

  const provinces = useMemo(() => {
    const ecas = user.ecas ?? [];
    return (user.provinces ?? [])
      .map((p) => ({ ...p, assigned: ecas.filter((e) => e.province_id === p.id) }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt"));
  }, [user.provinces, user.ecas]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><MapPin className="h-5 w-5 text-primary" /> Âmbito geográfico</CardTitle>
          <CardDescription>As províncias e ECAs cujos dados pode ver e registar.</CardDescription>
        </CardHeader>
        <CardContent>
          {fullAccess ? (
            <Notice>Acesso a todas as províncias e ECAs.</Notice>
          ) : provinces.length === 0 ? (
            <Notice muted>Ainda não tem províncias atribuídas. Contacte o administrador.</Notice>
          ) : (
            <ul className="space-y-3">
              {provinces.map((p) => (
                <li key={p.id} className="rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{p.name}</span>
                    {p.all_ecas ? (
                      <Badge variant="secondary" className="text-[11px]">Todas as ECAs</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {p.assigned.length} {p.assigned.length === 1 ? "ECA" : "ECAs"}
                      </span>
                    )}
                  </div>
                  {!p.all_ecas && p.assigned.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.assigned.map((e) => (
                        <Badge key={e.id} variant="outline" className="gap-1 font-normal">
                          <Building2 className="h-3 w-3" /> {e.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><ShieldCheck className="h-5 w-5 text-primary" /> Permissões</CardTitle>
          <CardDescription>
            Definidas pelo perfil <span className="font-medium text-foreground">{roleLabel(role)}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fullAccess ? (
            <Notice>Este perfil tem todas as permissões do sistema.</Notice>
          ) : modules.length === 0 ? (
            <Notice muted>Este perfil ainda não tem permissões.</Notice>
          ) : (
            <div className="divide-y">
              {modules.map((m) => (
                <div key={m.module} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                  <span className="w-40 flex-shrink-0 text-sm font-medium">{m.label}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {m.permissions.map((p) => (
                      <Badge key={p.id} variant="secondary" className="font-normal" title={p.description ?? p.name}>
                        {p.action_label ?? p.action}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Notice({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <div className={cn("rounded-xl border border-dashed p-4 text-sm", muted ? "text-muted-foreground" : "border-primary/30 bg-primary/5 text-primary")}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sessões                                                             */
/* ------------------------------------------------------------------ */

const deviceIcon = (device: string) =>
  /Android|iOS|telem|mobile/i.test(device) ? Smartphone : /Windows|macOS|Linux/i.test(device) ? Laptop : Monitor;

function Sessions() {
  const qc = useQueryClient();
  const { data: sessions, isLoading, isError, refetch } = useQuery({ queryKey: SESSIONS_KEY, queryFn: authApi.sessions });
  const [confirm, setConfirm] = useState<ApiSession | "others" | null>(null);

  const revoke = useMutation({
    mutationFn: (target: ApiSession | "others") =>
      target === "others" ? authApi.revokeOtherSessions() : authApi.revokeSession(target.id),
    onSuccess: (res) => toast({ title: res.message }),
    onError: (err) => toast({ title: "Não foi possível terminar a sessão", description: getErrorMessage(err), variant: "destructive" }),
    onSettled: () => { setConfirm(null); qc.invalidateQueries({ queryKey: SESSIONS_KEY }); },
  });

  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <Card className="rounded-2xl">
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle className="text-lg">Sessões ativas</CardTitle>
          <CardDescription>Dispositivos com sessão iniciada na sua conta. Termine as que não reconhecer.</CardDescription>
        </div>
        {others > 0 && (
          <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirm("others")}>
            <LogOut className="mr-2 h-4 w-4" /> Terminar as outras ({others})
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
        ) : isError ? (
          <div className="flex items-center justify-between rounded-xl border border-destructive/30 p-4 text-sm">
            <span className="text-destructive">Não foi possível carregar as sessões.</span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Tentar novamente</Button>
          </div>
        ) : (
          <ul className="divide-y rounded-xl border">
            {(sessions ?? []).map((s) => {
              const Icon = deviceIcon(s.device);
              return (
                <li key={s.id} className={cn("flex items-center gap-3 p-3 sm:p-4", s.current && "bg-primary/5")}>
                  <div className={cn("flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl", s.current ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{s.device}</span>
                      {s.current && <Badge className="h-5 bg-primary/15 text-[10px] text-primary hover:bg-primary/15">Esta sessão</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {s.current ? "Ativa agora" : `Última atividade ${ago(s.last_used_at ?? s.created_at)}`}
                      <span className="hidden sm:inline"> · Iniciada a {formatDate(s.created_at, "dd/MM/yyyy 'às' HH:mm")}</span>
                    </p>
                  </div>
                  {!s.current && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setConfirm(s)}
                    >
                      Terminar
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && !revoke.isPending && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "others" ? "Terminar as outras sessões?" : "Terminar esta sessão?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "others"
                ? `Vai terminar ${others} ${others === 1 ? "sessão" : "sessões"} noutros dispositivos. Este browser continua com sessão iniciada.`
                : confirm
                  ? `O dispositivo "${confirm.device}" vai ter de voltar a iniciar sessão.`
                  : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={revoke.isPending}
              onClick={(e) => { e.preventDefault(); if (confirm) revoke.mutate(confirm); }}
            >
              {revoke.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Terminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
