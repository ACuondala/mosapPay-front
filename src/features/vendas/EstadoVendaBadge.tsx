import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ESTILO: Record<string, { rotulo: string; classe: string }> = {
  pendente: { rotulo: "Pendente", classe: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  parcial: { rotulo: "Parcial", classe: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200" },
  pago: { rotulo: "Concluída", classe: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" },
  concluida: { rotulo: "Concluída", classe: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" },
  expirada: { rotulo: "Expirada", classe: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  em_atraso: { rotulo: "Em atraso", classe: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  cancelada: { rotulo: "Cancelada", classe: "bg-muted text-muted-foreground" },
  // Estados das vendas antigas (antes do pagamento parcelar)
  cancelado: { rotulo: "Cancelada", classe: "bg-muted text-muted-foreground" },
  falhado: { rotulo: "Falhada", classe: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
  processando: { rotulo: "A processar", classe: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
};

/**
 * Estado de pagamento de uma venda parcelada ou da sua FT
 * (pendente → parcial → concluída; expirada; cancelada).
 */
export function EstadoVendaBadge({ estado, className }: { estado: string | null | undefined; className?: string }) {
  if (!estado) return null;
  const e = ESTILO[estado] ?? { rotulo: estado, classe: "bg-muted text-muted-foreground" };

  return (
    <Badge variant="secondary" className={cn("font-medium", e.classe, className)}>
      {e.rotulo}
    </Badge>
  );
}
