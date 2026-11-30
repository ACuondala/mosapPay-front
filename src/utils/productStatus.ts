import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  MinusCircle,
  Archive,
  type LucideIcon,
} from "lucide-react";

export type ProductStockStatus =
  | "disponivel"
  | "baixo_stock"
  | "esgotado"
  | "reservado"
  | "indisponivel"
  | "descontinuado";

/** Estados que o fornecedor escolhe manualmente; substituem o cálculo automático enquanto activos. */
const MANUAL_OVERRIDES: ProductStockStatus[] = [
  "reservado",
  "indisponivel",
  "descontinuado",
];

/** Opções editáveis pelo fornecedor — "disponivel" aqui significa "sem estado manual, volta ao cálculo automático". */
export const MANUAL_STATUS_OPTIONS: {
  value: ProductStockStatus;
  label: string;
}[] = [
  { value: "disponivel", label: "Disponível (automático)" },
  { value: "reservado", label: "Reservado" },
  { value: "indisponivel", label: "Indisponível" },
  { value: "descontinuado", label: "Descontinuado" },
];

// Ícones lucide-react em vez de emoji — consistentes com o resto do
// vocabulário visual da app (AlertTriangle, XCircle, etc. já usados nos
// mesmos ecrãs) e nítidos em qualquer sistema/tema, ao contrário de emoji.
export const PRODUCT_STATUS_BADGE: Record<
  ProductStockStatus,
  {
    label: string;
    icon: LucideIcon;
    variant: "default" | "secondary" | "destructive" | "outline";
    className?: string;
  }
> = {
  disponivel: {
    label: "Disponível",
    icon: CheckCircle2,
    variant: "outline",
    className: "text-success border-success/40",
  },
  baixo_stock: {
    label: "Baixo Stock",
    icon: AlertTriangle,
    variant: "secondary",
    className: "text-warning border-amber-500/30",
  },
  esgotado: { label: "Esgotado", icon: XCircle, variant: "destructive" },
  reservado: {
    label: "Reservado",
    icon: Clock,
    variant: "outline",
    className: "text-info border-info/40",
  },
  indisponivel: {
    label: "Indisponível",
    icon: MinusCircle,
    variant: "outline",
    className: "text-muted-foreground",
  },
  descontinuado: {
    label: "Descontinuado",
    icon: Archive,
    variant: "secondary",
    className: "text-muted-foreground opacity-70",
  },
};

/** Baixo Stock/Esgotado nunca são gravados — são sempre calculados a partir de stock vs min_stock. */
export function computeProductStatus(product: {
  status?: string | null;
  stock: number;
  min_stock: number;
}): ProductStockStatus {
  if (
    product.status &&
    (MANUAL_OVERRIDES as string[]).includes(product.status)
  ) {
    return product.status as ProductStockStatus;
  }
  if (product.stock <= 0) return "esgotado";
  if (product.stock <= product.min_stock) return "baixo_stock";
  return "disponivel";
}
