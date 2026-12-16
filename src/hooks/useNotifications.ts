import { useCallback, useEffect, useRef } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage } from "@/integrations/api/client";
import { notificationsApi, type NotificationFilters } from "@/integrations/api/notifications";
import { useAuth } from "@/hooks/useAuth";

export type { AppNotification } from "@/integrations/api/notifications";

/** Todas as queries de notificações começam por esta chave. */
const KEY = "notifications";
/** Só enquanto a configuração do back não chega. */
const FALLBACK_POLL_SECONDS = 60;

/**
 * Ecrãs (chaves de query) a atualizar quando chega uma notificação nova da
 * categoria: o sino sabe da novidade antes das listagens abertas.
 */
const RELATED_QUERIES: Record<string, readonly (readonly string[])[]> = {
  fornecedores: [["suppliers"], ["admin", "suppliers"]],
};

/**
 * Configuração das notificações (categorias, tipos, paginação, intervalo),
 * definida no back. Atualiza-se com as listagens, porque traz as não lidas.
 */
export function useNotificationConfig() {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: [KEY, "config", user?.id],
    queryFn: notificationsApi.config,
    enabled: authReady && !!user,
    staleTime: 30 * 1000,
  });
}

/** Marcar como lida, marcar todas e apagar; atualizam todas as listagens. */
export function useNotificationActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: [KEY] });
  const onError = (err: unknown) => toast.error(getErrorMessage(err));

  const read = useMutation({ mutationFn: notificationsApi.markAsRead, onSuccess: refresh, onError });
  const readAll = useMutation({
    mutationFn: (category?: string | null) => notificationsApi.markAllAsRead(category),
    onSuccess: (result) => {
      refresh();
      if (result.updated > 0) {
        toast.success(result.updated === 1 ? "1 notificação marcada como lida." : `${result.updated} notificações marcadas como lidas.`);
      }
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: notificationsApi.remove,
    onSuccess: () => {
      refresh();
      toast.success("Notificação apagada.");
    },
    onError,
  });

  return {
    markAsRead: useCallback((id: string) => read.mutate(id), [read]),
    markAllAsRead: useCallback((category?: string | null) => readAll.mutate(category), [readAll]),
    deleteNotification: useCallback((id: string) => remove.mutate(id), [remove]),
    markingAll: readAll.isPending,
  };
}

/** Listagem paginada (página /notificacoes). */
export function useNotificationList(filters: NotificationFilters) {
  const { user, authReady } = useAuth();
  const { data: config } = useNotificationConfig();

  return useQuery({
    queryKey: [KEY, "list", user?.id, filters],
    queryFn: () => notificationsApi.list({ ...filters, per_page: filters.per_page ?? config?.per_page }),
    enabled: authReady && !!user && !!config,
    placeholderData: keepPreviousData,
    refetchInterval: (config?.poll_interval_seconds ?? FALLBACK_POLL_SECONDS) * 1000,
  });
}

/** As mais recentes, para o sino; procura novas ao intervalo do back. */
export function useNotifications() {
  const { user, authReady } = useAuth();
  const enabled = authReady && !!user;
  const configQuery = useNotificationConfig();
  const config = configQuery.data;
  const actions = useNotificationActions();

  const query = useQuery({
    queryKey: [KEY, "bell", user?.id, config?.bell_limit],
    queryFn: () => notificationsApi.list({ per_page: config?.bell_limit }),
    enabled: enabled && !!config,
    refetchInterval: (config?.poll_interval_seconds ?? FALLBACK_POLL_SECONDS) * 1000,
    // Sempre "velha": pede ao montar e ao voltar ao separador, sem esperar
    // pelo intervalo nem pelos 5 min de cache global.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  useRelatedRefresh(query.data?.data);

  const error = query.error ?? configQuery.error;

  return {
    config,
    notifications: enabled ? query.data?.data ?? [] : [],
    total: query.data?.meta.total ?? 0,
    unreadCount: enabled ? query.data?.meta.unread.total ?? config?.unread_total ?? 0 : 0,
    loading: !authReady || (enabled && (configQuery.isLoading || query.isLoading)),
    error: error ? getErrorMessage(error) : null,
    ...actions,
    subscribeToPush: useCallback(async () => false, []),
  };
}

/**
 * Ao ver notificações novas (que não estavam na leitura anterior), invalida as
 * listagens da sua categoria. A primeira leitura só regista o que já existia.
 */
function useRelatedRefresh(notifications: { id: string; category: string }[] | undefined) {
  const queryClient = useQueryClient();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!notifications) return;

    const previous = seen.current;
    seen.current = new Set(notifications.map((n) => n.id));
    if (!previous) return;

    const categories = new Set(notifications.filter((n) => !previous.has(n.id)).map((n) => n.category));
    categories.forEach((category) => {
      RELATED_QUERIES[category]?.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    });
  }, [notifications, queryClient]);
}
