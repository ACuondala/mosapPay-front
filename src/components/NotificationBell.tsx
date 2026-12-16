import { useState } from "react";
import { Bell, CheckCheck, BellRing } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useNotifications, type AppNotification } from "@/hooks/useNotifications";
import { NotificationItem } from "@/components/notifications/NotificationItem";

/**
 * Sino da barra de topo: as notificações mais recentes. Quantas mostra, as
 * categorias e o intervalo de atualização vêm do back.
 */
const NotificationBell = () => {
  const { config, notifications, total, unreadCount, error, loading, markAsRead, markAllAsRead, deleteNotification, subscribeToPush } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const openNotification = (n: AppNotification) => {
    if (!n.read) markAsRead(n.id);
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  const handleEnablePush = async () => {
    const result = await subscribeToPush();
    if (result) {
      toast.success("Notificações push activadas!");
    } else {
      toast.error("Não foi possível activar as notificações push. Verifique as permissões do browser.");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unreadCount > 0 ? `Notificações (${unreadCount} não lidas)` : "Notificações"}
        >
          <Bell className="h-5 w-5 text-muted-foreground" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-0.5 rounded-full bg-destructive text-destructive-foreground text-[10px] flex items-center justify-center font-bold">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[calc(100vw-2rem)] sm:w-96 p-0" align="end" sideOffset={8}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="font-heading font-semibold text-sm">
            Notificações
            {unreadCount > 0 && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{unreadCount} por ler</span>}
          </h3>
          <div className="flex items-center gap-1">
            {typeof window !== "undefined" && "Notification" in window && Notification.permission !== "granted" && (
              <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={handleEnablePush}>
                <BellRing className="h-3 w-3" /> Push
              </Button>
            )}
            {unreadCount > 0 && (
              <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={() => markAllAsRead()}>
                <CheckCheck className="h-3 w-3" /> Marcar tudo
              </Button>
            )}
          </div>
        </div>

        <ScrollArea className="max-h-[400px]">
          {loading ? (
            <p className="py-12 text-center text-sm text-muted-foreground">A carregar…</p>
          ) : error && notifications.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-12 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Sem notificações</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((n) => (
                <NotificationItem
                  key={n.id}
                  compact
                  notification={n}
                  categories={config?.categories}
                  onOpen={() => openNotification(n)}
                  onRead={() => markAsRead(n.id)}
                  onDelete={() => deleteNotification(n.id)}
                />
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="border-t border-border p-2">
          <Button asChild variant="ghost" size="sm" className="w-full text-xs">
            <Link to="/notificacoes" onClick={() => setOpen(false)}>
              {total > notifications.length ? `Ver todas (${total})` : "Ver todas as notificações"}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default NotificationBell;
