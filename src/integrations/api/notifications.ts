import { api, type PaginatedResponse } from "@/integrations/api/client";

/**
 * Notificações da plataforma. As categorias, os tipos, a paginação e o
 * intervalo de atualização vêm todos do back (GET /notifications/config):
 * o front não define nenhum.
 */

export interface AppNotification {
  id: string;
  category: string;
  type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  /** Caminho no front para abrir o registo. */
  link: string | null;
  details: Record<string, unknown> | null;
  read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationCategory {
  key: string;
  label: string;
  description: string;
  /** Nome de um ícone lucide (ex.: "store"). */
  icon: string;
  /** Cor do ícone (blue, amber, purple, green, emerald, orange, red, neutral). */
  tone: string;
  unread: number;
}

export interface NotificationType {
  key: string;
  category: string;
  label: string;
}

export interface NotificationConfig {
  categories: NotificationCategory[];
  types: NotificationType[];
  unread_total: number;
  poll_interval_seconds: number;
  per_page: number;
  max_per_page: number;
  bell_limit: number;
}

export interface UnreadCount {
  total: number;
  by_category: Record<string, number>;
}

export type NotificationList = PaginatedResponse<AppNotification> & {
  meta: PaginatedResponse<AppNotification>["meta"] & { unread: UnreadCount };
};

export interface NotificationFilters {
  category?: string | null;
  unread?: boolean;
  page?: number;
  per_page?: number;
}

export const notificationsApi = {
  config: () => api.get<{ data: NotificationConfig }>("/notifications/config").then((r) => r.data),

  list: (filters: NotificationFilters = {}) =>
    api.get<NotificationList>("/notifications", {
      category: filters.category ?? undefined,
      unread: filters.unread ? 1 : undefined,
      page: filters.page,
      per_page: filters.per_page,
    }),

  unreadCount: () => api.get<{ data: UnreadCount }>("/notifications/unread-count").then((r) => r.data),

  markAsRead: (id: string) => api.patch<{ data: AppNotification }>(`/notifications/${id}/read`).then((r) => r.data),

  markAllAsRead: (category?: string | null) =>
    api.post<{ data: { updated: number } }>("/notifications/read-all", category ? { category } : {}).then((r) => r.data),

  remove: (id: string) => api.delete(`/notifications/${id}`),
};
