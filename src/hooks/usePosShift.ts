import { useCallback, useEffect, useRef, useState } from "react";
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
