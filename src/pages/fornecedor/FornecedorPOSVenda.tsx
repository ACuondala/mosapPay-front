import { useState, useCallback } from "react";
import { useOutletContext } from "react-router-dom";
import Mosap3PayPOS from "@/pages/Mosap3PayPOS";
import ShiftGate from "@/components/fornecedor/ShiftGate";
import type { PosShiftSession } from "@/hooks/usePosShift";

/**
 * POS do portal (ecrã e kiosk originais). Tudo o que é dado e regra vem da
 * API: produtores, PATEC, carrinho, código SMS, venda, parcelas e factura.
 */
const FornecedorPOSVenda = () => {
  const { supplier, isSeller } = useOutletContext<{
    supplier: { id: string; name?: string };
    isSeller: boolean;
  }>();
  const [shift, setShift] = useState<PosShiftSession | null>(null);
  const onShiftReady = useCallback((s: PosShiftSession) => setShift(s), []);
  // Há uma venda em curso no ecrã do POS agora — usado pelo ShiftGate para
  // bloquear o fecho do turno a meio de uma venda e para não fechar
  // automaticamente ao detectar a aba/browser a fechar.
  const [saleInProgress, setSaleInProgress] = useState(false);
  if (!supplier?.id) return null;

  // O dono não é um "vendedor" registado (sem turno associável) — vende
  // directamente, sem passar pelo controlo de turno. Só vendedores reais
  // (supplier_sellers) têm o turno como ciclo de vida da sua sessão.
  if (!isSeller) {
    return <Mosap3PayPOS forcedSupplierId={supplier.id} />;
  }

  return (
    <ShiftGate
      onShiftReady={onShiftReady}
      saleInProgress={saleInProgress}
    >
      {(closeShiftAndLogout) =>
        shift && (
          <Mosap3PayPOS
            forcedSupplierId={supplier.id}
            shiftContext={{
              shift_id: shift.shift_id,
              seller_id: shift.seller_id,
              seller_name: shift.seller_name,
              pos_id: shift.pos_id,
              pos_code: shift.pos_code,
              pos_label: shift.pos_label,
            }}
            onExitShift={closeShiftAndLogout}
            onSaleActivityChange={setSaleInProgress}
          />
        )
      }
    </ShiftGate>
  );
};

export default FornecedorPOSVenda;
