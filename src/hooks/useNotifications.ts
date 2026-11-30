import { useEffect, useState, useCallback, useRef } from "react";
import { api } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: string;
  entity_type: string | null;
  entity_id: string | null;
  read: boolean;
  created_at: string;
}

export function useNotifications() {
  const { user, authReady } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!user || !authReady) return;
    const res = await api.get<{ data: AppNotification[] }>("/notification", {
      user_id: user.id,
      order_by: "created_at",
      order_dir: "desc",
      per_page: 50,
    });
    const data = res.data ?? [];
    setNotifications(data);
    setUnreadCount(data.filter((n) => !n.read).length);
    setLoading(false);
  }, [user, authReady]);

  const markAsRead = useCallback(async (notificationId: string) => {
    await api.patch(`/notification/${notificationId}`, { read: true });
    setNotifications((prev) => prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllAsRead = useCallback(async () => {
    if (!user) return;
    await api.post("/notification/mark-all-read", { user_id: user.id });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }, [user]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    await api.delete(`/notification/${notificationId}`);
    setNotifications((prev) => {
      const n = prev.find((x) => x.id === notificationId);
      if (n && !n.read) setUnreadCount((c) => Math.max(0, c - 1));
      return prev.filter((x) => x.id !== notificationId);
    });
  }, []);

  useEffect(() => {
    if (!authReady) { setLoading(true); return; }
    if (!user) { setNotifications([]); setUnreadCount(0); setLoading(false); return; }

    fetchNotifications();
    intervalRef.current = setInterval(fetchNotifications, 2 * 60 * 1000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [user, authReady, fetchNotifications]);

  const subscribeToPush = useCallback(async () => false, []);

  return { notifications, unreadCount, loading, markAsRead, markAllAsRead, deleteNotification, subscribeToPush };
}
