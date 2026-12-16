import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Loader2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import type { ManualMovementType } from "@/integrations/api/stock";
import type { ApiSupplierProduct } from "@/integrations/api/suppliers";
import type { ProductWriter } from "./catalogSource";
import { Field } from "./shared";
import { formatQty, toNumber } from "./keys";

const TYPES: Array<{ value: ManualMovementType; label: string; hint: string; icon: LucideIcon }> = [
  { value: "entrada", label: "Entrada", hint: "Mercadoria recebida", icon: ArrowDownToLine },
  { value: "saida", label: "Saída", hint: "Quebra, perda ou devolução", icon: ArrowUpFromLine },
  { value: "ajuste", label: "Acerto", hint: "Contagem do inventário", icon: ClipboardCheck },
];

/**
 * Entrada, saída ou acerto de inventário. A API valida (motivo, stock
 * insuficiente, acerto sem diferença), bloqueia o produto e regista o
 * movimento; aqui só se recolhem os dados.
 */
export default function StockMovementDialog({ writer, sourceKey, product, initialType = "entrada", onClose }: {
  writer: ProductWriter;
  sourceKey: readonly unknown[];
  product: ApiSupplierProduct | null;
  /** O tipo já escolhido ao abrir (ex.: "Registar saída"). */
  initialType?: ManualMovementType;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [type, setType] = useState<ManualMovementType>("entrada");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!product) return;
    setType(initialType);
    setQuantity("");
    setReason("");
    setErrors({});
  }, [product, initialType]);

  const save = useMutation({
    mutationFn: () => writer.move(product!.id, { type, quantity: toNumber(quantity), reason: reason.trim() || null }),
    onSuccess: () => {
      toast.success("Movimento registado");
      qc.invalidateQueries({ queryKey: sourceKey });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const qty = toNumber(quantity);
  const qtyInvalid = quantity.trim() !== "" && (Number.isNaN(qty) || qty < 0 || (type !== "ajuste" && qty === 0));
  const needsReason = type !== "entrada";
  const canSave = quantity.trim() !== "" && !qtyInvalid && (!needsReason || reason.trim().length >= 3) && !save.isPending;

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Movimentar stock</DialogTitle>
          <DialogDescription>
            {product?.name} · stock atual <span className="font-medium text-foreground">{product ? formatQty(product.stock) : ""} {product?.unit}</span>
          </DialogDescription>
        </DialogHeader>

        <form id="stock-movement-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }}>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tipo de movimento">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={type === t.value}
                onClick={() => { setType(t.value); setErrors({}); }}
                className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-center text-sm transition-colors ${
                  type === t.value ? "border-primary bg-primary/5 text-primary" : "hover:bg-muted/50"
                }`}
              >
                <t.icon className="h-5 w-5" />
                <span className="font-medium">{t.label}</span>
                <span className="text-[11px] leading-tight text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>

          <Field
            htmlFor="movement-quantity"
            label={type === "ajuste" ? `Stock contado (${product?.unit ?? ""})` : `Quantidade (${product?.unit ?? ""})`}
            required
            error={errors.quantity ?? (qtyInvalid ? (type === "ajuste" ? "Indique um valor igual ou superior a 0" : "Indique um valor maior que 0") : undefined)}
            hint={type === "ajuste" ? "O stock passa a ser este valor." : undefined}
          >
            <Input id="movement-quantity" value={quantity} onChange={(e) => { setQuantity(e.target.value); setErrors({}); }} inputMode="decimal" autoFocus />
          </Field>

          <Field label="Motivo" htmlFor="movement-reason" required={needsReason} error={errors.reason}>
            <Textarea
              id="movement-reason"
              rows={2}
              value={reason}
              onChange={(e) => { setReason(e.target.value); setErrors({}); }}
              maxLength={500}
              placeholder={type === "entrada" ? "Ex.: guia de remessa n.º 123 (opcional)" : type === "saida" ? "Ex.: sacos danificados no armazém" : "Ex.: contagem de fim de mês"}
            />
          </Field>
        </form>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="stock-movement-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Registar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
