import {
  Bell,
  Gift,
  MapPin,
  ShoppingCart,
  Store,
  User,
  Wheat,
  AlertTriangle,
  CreditCard,
  FileText,
  Package,
  School,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import type { NotificationCategory } from "@/integrations/api/notifications";

/**
 * Traduz o ícone e a cor que o back escolheu (NotificationCatalog) para o
 * componente e as classes. Um nome desconhecido cai no sino neutro.
 */
const ICONS: Record<string, LucideIcon> = {
  bell: Bell,
  gift: Gift,
  "map-pin": MapPin,
  "shopping-cart": ShoppingCart,
  store: Store,
  user: User,
  wheat: Wheat,
  "alert-triangle": AlertTriangle,
  "credit-card": CreditCard,
  "file-text": FileText,
  package: Package,
  school: School,
  smartphone: Smartphone,
};

const TONES: Record<string, string> = {
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
  amber: "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300",
  purple: "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300",
  green: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
  emerald: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300",
  orange: "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300",
  red: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300",
  neutral: "bg-muted text-muted-foreground",
};

export function notificationIcon(name?: string | null): LucideIcon {
  return (name && ICONS[name]) || Bell;
}

export function notificationTone(tone?: string | null): string {
  return (tone && TONES[tone]) || TONES.neutral;
}

/** Ícone e cor de uma categoria (pela chave), com recurso ao neutro. */
export function categoryVisual(categories: NotificationCategory[] | undefined, key: string) {
  const category = categories?.find((c) => c.key === key);
  return {
    Icon: notificationIcon(category?.icon),
    toneClass: notificationTone(category?.tone),
    label: category?.label ?? key,
  };
}
