import { useState, useCallback, useEffect } from "react";
import { Navigate, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import Mosap3PayPOS from "@/pages/Mosap3PayPOS";
import ShiftGate from "@/components/fornecedor/ShiftGate";
import type { PosShiftSession } from "@/hooks/usePosShift";

/**
 * Kiosk de venda do vendedor (sempre em kiosk, com o turno aberto). Tudo o
 * que é dado e regra vem da API: produtores, PATEC, carrinho, código SMS,
 * venda, parcelas e factura. A conta do fornecedor não vende (a API recusa):
 * é reencaminhada para os terminais POS.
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
  useEffect(() => {
    if (supplier?.id && !isSeller) {
      toast.info("A conta do fornecedor não vende. As vendas são feitas pelos vendedores, no kiosk.");
    }
  }, [supplier?.id, isSeller]);

  if (!supplier?.id) return null;

  // Só vendedores (com turno) vendem; o fornecedor gere os terminais.
  if (!isSeller) {
    return <Navigate to="/fornecedor/pos" replace />;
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
