import { Check, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationCategory } from "@/integrations/api/notifications";
import { categoryVisual } from "./notificationVisuals";

function timeAgo(date: string) {
  try {
    return formatDistanceToNow(new Date(date), { addSuffix: true, locale: pt });
  } catch {
    return "";
  }
}

interface NotificationItemProps {
  notification: AppNotification;
  categories?: NotificationCategory[];
  onOpen: () => void;
  onRead: () => void;
  onDelete: () => void;
  /** Mostra o nome da categoria (na página; o sino não tem espaço). */
  showCategory?: boolean;
  compact?: boolean;
}

/** Uma notificação: ícone e cor da categoria (do back), texto e ações. */
export function NotificationItem({ notification: n, categories, onOpen, onRead, onDelete, showCategory, compact }: NotificationItemProps) {
  const { Icon, toneClass, label } = categoryVisual(categories, n.category);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "flex items-start gap-3 hover:bg-muted/50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "px-4 py-3" : "px-4 sm:px-5 py-4",
        !n.read && "bg-primary/5",
      )}
    >
      <div className={cn("rounded-full flex items-center justify-center flex-shrink-0 mt-0.5", compact ? "h-8 w-8" : "h-10 w-10", toneClass)}>
        <Icon className={compact ? "h-4 w-4" : "h-5 w-5"} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={cn("text-sm leading-tight", !n.read ? "font-semibold" : "font-medium")}>
            {!n.read && <span className="inline-block h-2 w-2 rounded-full bg-primary mr-1.5 align-middle" aria-label="Não lida" />}
            {n.title}
          </p>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {!n.read && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={(e) => {
                  e.stopPropagation();
                  onRead();
                }}
                title="Marcar como lida"
                aria-label="Marcar como lida"
              >
                <Check className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              title="Apagar"
              aria-label="Apagar notificação"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <p className={cn("text-muted-foreground mt-0.5", compact ? "text-xs line-clamp-2" : "text-sm")}>{n.body}</p>
        <p className="text-[11px] text-muted-foreground/70 mt-1">
          {showCategory && <span className="font-medium">{label} · </span>}
          {timeAgo(n.created_at)}
        </p>
      </div>
    </div>
  );
}
