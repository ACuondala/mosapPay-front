import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage } from "@/integrations/api/client";
import {
  closeShift,
  fetchPosSession,
  openShift,
  type AvailablePosTerminal,
  type PosShiftSession,
  type SellerLoginInfo,
} from "@/lib/posShift";

export type { PosShiftSession };

/**
 * O turno é o ciclo de vida real da sessão do vendedor — fechar a aba,
 * fechar o browser ou trocar de browser NÃO fecha o turno: ao entrar,
 * pergunta-se à API se já há um turno aberto antes de mostrar a escolha de
 * terminal. Só fecha por acção explícita ("Fechar turno e sair"), que quem
 * usa este hook pode bloquear enquanto houver uma venda em curso — ver
 * requestClose em ShiftGate.tsx.
 */
export function usePosShift() {
  const [shift, setShift] = useState<PosShiftSession | null>(null);
  const [seller, setSeller] = useState<SellerLoginInfo | null>(null);
  const [terminals, setTerminals] = useState<AvailablePosTerminal[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { user, clearSession } = useAuth();

  // Evita fechar o turno duas vezes com cliques repetidos em "Fechar turno".
  const closingRef = useRef(false);
  // Último aviso de fecho mostrado (um por prazo).
  const warnedRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoadingOptions(true);
    setLoadError(null);
    try {
      const state = await fetchPosSession();
      setSeller(state.seller);
      setTerminals(state.terminals);
      setShift(state.shift);
    } catch (e) {
      setSeller(null);
      setTerminals([]);
      setLoadError(getErrorMessage(e));
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  // A API fecha o turno sozinha quando a escala termina e não há vendas
  // (ver ShiftAutoCloseService). Confirma o estado a cada minuto: se o turno
  // já não estiver aberto, termina a sessão como no fecho manual.
  const shiftId = shift?.shift_id;
  useEffect(() => {
    if (!shiftId) return;
    const timer = window.setInterval(async () => {
      try {
        const state = await fetchPosSession();
        const current = state.shift;
        if (current?.shift_id === shiftId) {
          // Só actualiza se o prazo mudou (evita re-render do kiosk a cada minuto).
          setShift((prev) =>
            prev?.auto_close_at === current.auto_close_at &&
            prev?.schedule_end === current.schedule_end
              ? prev
              : current,
          );
          const closesAt = current.auto_close_at ? new Date(current.auto_close_at) : null;
          if (closesAt && Date.now() < closesAt.getTime() && warnedRef.current !== current.auto_close_at) {
            const end = current.schedule_end ? new Date(current.schedule_end) : null;
            if (end && Date.now() >= end.getTime()) {
              warnedRef.current = current.auto_close_at;
              const hora = closesAt.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
              toast.warning(`A sua escala terminou. Sem vendas, o turno fecha às ${hora}.`);
            }
          }
          return;
        }
        if (closingRef.current) return;
        closingRef.current = true;
        setShift(null);
        toast.info("O turno foi fechado: a sua escala terminou.");
        clearSession("/auth?profile=fornecedor");
      } catch {
        // Sem rede: tenta outra vez no minuto seguinte.
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [shiftId, clearSession]);

  const open = useCallback(
    async (posId: string) => {
      if (!seller) throw new Error("Vendedor não identificado");
      try {
        const s = await openShift(seller, posId);
        closingRef.current = false;
        setShift(s);
        return s;
      } catch (e) {
        // O terminal pode ter sido ocupado entretanto — actualiza a lista.
        void load();
        throw e;
      }
    },
    [seller, load],
  );

  const close = useCallback(
    async (note?: string) => {
      if (!shift || closingRef.current) return;
      closingRef.current = true;
      try {
        await closeShift(note);
      } catch (e) {
        // Falhou — não ficou fechado, permite tentar outra vez.
        closingRef.current = false;
        throw e;
      }
      setShift(null);
      // Cada turno de vendedor é o ciclo de vida da sua sessão — fechar o
      // turno termina a sessão (o próximo vendedor faz login de novo).
      clearSession("/auth?profile=fornecedor");
    },
    [shift, clearSession],
  );

  return {
    shift,
    seller,
    terminals,
    loadingOptions,
    loadError,
    reload: load,
    open,
    close,
  };
}
