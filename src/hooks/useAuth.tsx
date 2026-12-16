import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getToken } from "@/integrations/api/client";
import { authApi, type ApiUser } from "@/integrations/api/auth";

export type AppRole = string;

export interface AuthUser {
  id: string;
  email: string;
}

interface AuthState {
  user: AuthUser | null;
  /** Utilizador tal como a API o devolve (perfil, permissões, províncias, ECAs). */
  authUser: ApiUser | null;
  profile: { full_name: string; phone: string | null } | null;
  roles: AppRole[];
  permissions: string[];
  loading: boolean;
  authReady: boolean;
  hasRole: (role: AppRole) => boolean;
  hasAnyRole: (roles: AppRole[]) => boolean;
  hasPermission: (permission: string) => boolean;
  isAdmin: boolean;
  /** Regista na app o utilizador devolvido pelo login. */
  setSession: (user: ApiUser) => void;
  clearSession: (redirectTo?: string) => void;
}

const AuthContext = createContext<AuthState>({
  user: null,
  authUser: null,
  profile: null,
  roles: [],
  permissions: [],
  loading: true,
  authReady: false,
  hasRole: () => false,
  hasAnyRole: () => false,
  hasPermission: () => false,
  isAdmin: false,
  setSession: () => {},
  clearSession: () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [authUser, setAuthUser] = useState<ApiUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const queryClient = useQueryClient();
  const sessionUserId = useRef<string | null>(null);
  sessionUserId.current = authUser?.id ?? null;

  // Restaura a sessão: com token, a API diz quem é o utilizador; um token
  // expirado ou revogado devolve 401 e o cliente HTTP limpa-o.
  useEffect(() => {
    let cancelled = false;

    if (!getToken()) {
      setAuthReady(true);
      return;
    }

    authApi
      .me()
      .then((u) => {
        if (!cancelled) setAuthUser(u);
      })
      .catch(() => {
        if (!cancelled) setAuthUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // As permissões podem mudar em /perfis: ao voltar à aplicação, relê a sessão
  // para o menu e as rotas refletirem o perfil atual.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || !getToken()) return;
      authApi.me().then(setAuthUser).catch(() => {});
    };

    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  // O login não recarrega a página: com outro utilizador (ou sem sessão
  // antes), descarta o que ficou em cache, para os ecrãs pedirem dados novos.
  // Atualizar o próprio perfil mantém a cache.
  const setSession = useCallback((u: ApiUser) => {
    if (sessionUserId.current !== u.id) queryClient.clear();
    sessionUserId.current = u.id;
    setAuthUser(u);
    setAuthReady(true);
  }, [queryClient]);

  const clearSession = useCallback((redirectTo: string = "/auth") => {
    const revoke = getToken() ? authApi.logout().catch(() => {}) : Promise.resolve();
    setAuthUser(null);
    // Recarga total (depois de revogar o token, para o pedido não ser
    // cancelado): nenhum estado da sessão anterior fica em memória.
    revoke.then(() => {
      if (window.location.pathname + window.location.search !== redirectTo) {
        window.location.replace(redirectTo);
      }
    });
  }, []);

  const value = useMemo<AuthState>(() => {
    const roles = authUser?.role ? [authUser.role.name] : [];
    const permissions = authUser?.role?.permissions?.map((p) => p.name) ?? [];

    return {
      user: authUser ? { id: authUser.id, email: authUser.email } : null,
      authUser,
      profile: authUser ? { full_name: authUser.name, phone: null } : null,
      roles,
      permissions,
      loading: !authReady,
      authReady,
      hasRole: (role) => roles.includes(role),
      hasAnyRole: (r) => r.some((role) => roles.includes(role)),
      // O super-admin tem todas as permissões (a API aplica a mesma regra).
      hasPermission: (permission) => roles.includes("admin") || permissions.includes(permission),
      isAdmin: roles.includes("admin"),
      setSession,
      clearSession,
    };
  }, [authUser, authReady, setSession, clearSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
