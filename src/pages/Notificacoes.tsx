import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bell, CheckCheck, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { cn } from "@/lib/utils";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { notificationIcon } from "@/components/notifications/notificationVisuals";
import { useNotificationActions, useNotificationConfig, useNotificationList } from "@/hooks/useNotifications";
import type { AppNotification } from "@/integrations/api/notifications";

/**
 * Todas as notificações do utilizador. As categorias (nome, ícone, cor,
 * descrição), a paginação e o intervalo de atualização vêm do back
 * (GET /notifications/config). A categoria e o filtro ficam no endereço.
 */
export default function Notificacoes() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const category = params.get("categoria");
  const unreadOnly = params.get("estado") === "nao-lidas";
  const [page, setPage] = useState(1);

  const configQuery = useNotificationConfig();
  const config = configQuery.data;
  const listQuery = useNotificationList({ category, unread: unreadOnly, page });
  const { markAsRead, markAllAsRead, deleteNotification, markingAll } = useNotificationActions();

  // Mudar de filtro volta à primeira página.
  useEffect(() => setPage(1), [category, unreadOnly]);

  const setFilter = (key: "categoria" | "estado", value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const openNotification = (n: AppNotification) => {
    if (!n.read) markAsRead(n.id);
    if (n.link) navigate(n.link);
  };

  // Ao apagar a última da última página, volta à página anterior.
  const lastPage = listQuery.data?.meta.last_page;
  useEffect(() => {
    if (lastPage && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);

  const unread = listQuery.data?.meta.unread;
  const unreadTotal = unread?.total ?? config?.unread_total ?? 0;
  const unreadOf = (key: string) => unread?.by_category[key] ?? config?.categories.find((c) => c.key === key)?.unread ?? 0;
  const selected = config?.categories.find((c) => c.key === category);
  const unreadInView = category ? unreadOf(category) : unreadTotal;
  const meta = listQuery.data?.meta;
  const items = listQuery.data?.data ?? [];

  if (configQuery.isError) {
    return <ErrorState error={configQuery.error} onRetry={() => configQuery.refetch()} title="Não foi possível carregar as notificações" />;
  }

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="page-title text-xl md:text-2xl flex items-center gap-2">
            <Bell className="h-6 w-6 text-primary" />
            Notificações
          </h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-1">
            {unreadTotal > 0
              ? `${unreadTotal} ${unreadTotal === 1 ? "notificação por ler" : "notificações por ler"}`
              : "Está tudo lido."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 self-start"
          disabled={unreadInView === 0 || markingAll}
          onClick={() => markAllAsRead(category)}
        >
          <CheckCheck className="h-4 w-4" />
          {selected ? `Marcar ${selected.label.toLowerCase()} como lidas` : "Marcar todas como lidas"}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        {/* Categorias (do back) */}
        <nav aria-label="Categorias" className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0 -mx-4 px-4 lg:mx-0 lg:px-0">
          {!config
            ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-32 lg:w-full flex-shrink-0" />)
            : [
                { key: null as string | null, label: "Todas", icon: "bell", count: unreadTotal },
                ...config.categories.map((c) => ({ key: c.key as string | null, label: c.label, icon: c.icon, count: unreadOf(c.key) })),
              ].map((item) => {
                const Icon = notificationIcon(item.icon);
                const active = item.key === category;
                return (
                  <button
                    key={item.key ?? "all"}
                    type="button"
                    onClick={() => setFilter("categoria", item.key)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap flex-shrink-0 transition-colors",
                      active ? "bg-primary text-primary-foreground" : "hover:bg-muted text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.count > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 text-[11px] font-semibold min-w-[20px] text-center",
                          active ? "bg-primary-foreground/20" : "bg-destructive text-destructive-foreground",
                        )}
                      >
                        {item.count > 99 ? "99+" : item.count}
                      </span>
                    )}
                  </button>
                );
              })}
        </nav>

        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-heading font-semibold text-sm">{selected?.label ?? "Todas as notificações"}</h2>
              {selected?.description && <p className="text-xs text-muted-foreground">{selected.description}</p>}
            </div>
            <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Estado">
              {[
                { value: null, label: "Todas" },
                { value: "nao-lidas", label: "Não lidas" },
              ].map((option) => {
                const active = (option.value === "nao-lidas") === unreadOnly;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => setFilter("estado", option.value)}
                    aria-pressed={active}
                    className={cn("px-3 py-1 text-xs rounded-sm transition-colors", active ? "bg-muted font-semibold" : "text-muted-foreground hover:text-foreground")}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Card className="overflow-hidden">
            {listQuery.isError ? (
              <ErrorState error={listQuery.error} onRetry={() => listQuery.refetch()} />
            ) : !listQuery.data ? (
              <div className="divide-y divide-border">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex gap-3 px-5 py-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-3 w-3/4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <Inbox className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm font-medium">{unreadOnly ? "Sem notificações por ler" : "Sem notificações"}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {selected ? `Ainda não há notificações de ${selected.label.toLowerCase()}.` : "Quando houver novidades, aparecem aqui."}
                </p>
              </div>
            ) : (
              <div className={cn("divide-y divide-border", listQuery.isPlaceholderData && "opacity-60")}>
                {items.map((n) => (
                  <NotificationItem
                    key={n.id}
                    notification={n}
                    categories={config?.categories}
                    showCategory={!category}
                    onOpen={() => openNotification(n)}
                    onRead={() => markAsRead(n.id)}
                    onDelete={() => deleteNotification(n.id)}
                  />
                ))}
              </div>
            )}
          </Card>

          {meta && meta.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">
                {meta.from}–{meta.to} de {meta.total}
              </span>
              {meta.last_page > 1 && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Anterior
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    {meta.current_page} / {meta.last_page}
                  </span>
                  <Button variant="outline" size="sm" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>
                    Próximo
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
