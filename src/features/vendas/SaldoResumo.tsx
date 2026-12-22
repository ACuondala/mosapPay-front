import { formatKz } from "@/lib/numberFormat";
import { cn } from "@/lib/utils";
import type { LimitesHoje } from "./api";

/** Quanto o produtor ainda pode pagar hoje: valor do dia e transacções que restam. */
export function valorPagavelHoje(limites: LimitesHoje | null): number | null {
  if (!limites) return null;
  const porValor = limites.valor_restante_hoje ?? Infinity;
  const porTransaccoes = limites.max_por_transaccao * limites.restantes_hoje;
  const v = Math.min(porValor, porTransaccoes);
  return Number.isFinite(v) ? Math.max(0, v) : null;
}

/**
 * Saldo de incentivo e valor que se pode pagar hoje, junto ao total do
 * carrinho. A compra nunca passa do saldo; acima do que se paga hoje, o
 * resto fica em dívida para os próximos dias.
 */
export function SaldoResumo({
  saldo,
  limites,
  total,
  className,
}: {
  saldo: number;
  limites: LimitesHoje | null;
  total: number;
  className?: string;
}) {
  const hoje = valorPagavelHoje(limites);
  const acimaDoSaldo = total > saldo;
  const resto = hoje !== null && !acimaDoSaldo && total > hoje ? total - hoje : 0;

  return (
    <div className={cn("space-y-0.5 text-xs", className)} aria-label="Saldo do produtor">
      <div className="flex justify-between">
        <span>Saldo de incentivo</span>
        <span className="font-mono">{formatKz(saldo)}</span>
      </div>
      {hoje !== null && (
        <div className="flex justify-between">
          <span>Pode pagar hoje</span>
          <span className="font-mono">{formatKz(hoje)}</span>
        </div>
      )}
      {acimaDoSaldo ? (
        <p role="alert" className="pt-1 text-center font-semibold text-red-500">
          Saldo insuficiente: retire {formatKz(total - saldo)} do carrinho.
        </p>
      ) : resto > 0 ? (
        <p className="pt-1 text-center">
          Hoje paga {formatKz(hoje ?? 0)}; os restantes {formatKz(resto)} ficam para os próximos dias.
        </p>
      ) : null}
    </div>
  );
}
