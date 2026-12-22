import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Lê "2", "2,5" ou "2.5" (até 2 casas decimais). Devolve null se não for uma quantidade válida. */
export function parseCartQty(raw: string): number | null {
  const v = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n > 0 ? n : null;
}

const formatQty = (n: number) => String(n).replace(".", ",");

/**
 * Quantidade editável de uma linha do carrinho. A alteração só é aplicada ao
 * sair do campo ou com Enter; um valor inválido volta ao anterior. Os limites
 * (PATEC, stock, saldo) são verificados por quem recebe `onCommit`, e de novo
 * no servidor ao criar a venda.
 */
export function CartQtyInput({
  value,
  unit,
  onCommit,
  className,
}: {
  value: number;
  unit?: string;
  onCommit: (qty: number) => void;
  className?: string;
}) {
  const [text, setText] = useState(formatQty(value));

  // Acompanha mudanças vindas dos botões − / + ou de um ajuste ao limite.
  useEffect(() => setText(formatQty(value)), [value]);

  const commit = () => {
    const qty = parseCartQty(text);
    if (qty === null || qty === value) {
      setText(formatQty(value));
      return;
    }
    onCommit(qty);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setText(formatQty(value));
          e.currentTarget.blur();
        }
      }}
      aria-label={`Quantidade${unit ? ` (${unit})` : ""}`}
      className={cn(
        "h-6 w-12 rounded border text-center text-xs font-bold outline-none focus:ring-2 focus:ring-primary",
        className,
      )}
    />
  );
}
