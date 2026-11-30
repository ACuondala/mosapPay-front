import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchAvailablePosTerminals,
  fetchOpenShiftForSeller,
  fetchSellerLoginInfo,
  openShift,
  readShiftSession,
  saveShiftSession,
  type AvailablePosTerminal,
  type PosShiftSession,
  type SellerLoginInfo,
} from "@/lib/posShift";

export type { PosShiftSession };

/**
 * O turno é o ciclo de vida real da sessão do vendedor — fechar a aba,
 * fechar o browser ou trocar de browser NÃO fecha o turno (ver o efeito de
 * retoma abaixo, que pergunta ao backend antes de mostrar o ecrã de escolha
 * de terminal). Só fecha por acção explícita ("Fechar turno e sair"), que
 * quem usa este hook pode bloquear enquanto houver uma venda em curso — ver
 * requestClose em ShiftGate.tsx.
 */
export function usePosShift(supplierId: string | undefined) {
  // Lê de forma síncrona logo no estado inicial — se isto fosse só num
  // useEffect, o primeiro render via sempre shift=null mesmo quando já
  // existe um turno guardado nesta sessão do browser.
  const [shift, setShift] = useState<PosShiftSession | null>(() =>
    supplierId ? readShiftSession(supplierId) : null,
  );
  const [seller, setSeller] = useState<SellerLoginInfo | null>(null);
  const [terminals, setTerminals] = useState<AvailablePosTerminal[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const { user, clearSession } = useAuth();

  // Evita fechar o turno duas vezes com cliques repetidos em "Fechar turno".
  const closingRef = useRef(false);

  useEffect(() => {
    if (!supplierId) return;
    setShift(readShiftSession(supplierId));
  }, [supplierId]);

  // Ao aceder à plataforma sem turno guardado nesta aba, pergunta primeiro
  // ao backend se este vendedor já tem um turno aberto (pode ter fechado a
  // aba/browser ou trocado de browser — o turno é o ciclo de vida real da
  // sessão, não deve pedir para escolher caixa outra vez enquanto continuar
  // aberto). Só mostra o ecrã de escolha de terminal quando não há nenhum.
  useEffect(() => {
    if (!supplierId || !user || shift) return;
    let cancelled = false;
    setLoadingOptions(true);
    (async () => {
      try {
        const s = await fetchSellerLoginInfo(supplierId, user.id);
        if (cancelled) return;
        setSeller(s);

        const existing = await fetchOpenShiftForSeller(s.id);
        if (cancelled) return;
        if (existing) {
          closingRef.current = false;
          saveShiftSession(supplierId, existing);
          setShift(existing);
          return;
        }

        if (!s.store_id) {
          setTerminals([]);
          return;
        }
        const t = await fetchAvailablePosTerminals(supplierId, s.store_id);
        if (!cancelled) setTerminals(t);
      } catch {
        if (!cancelled) {
          setSeller(null);
          setTerminals([]);
        }
      } finally {
        if (!cancelled) setLoadingOptions(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supplierId, user, shift]);

  const open = useCallback(
    async (posId: string) => {
      if (!supplierId) throw new Error("Fornecedor não definido");
      if (!seller) throw new Error("Vendedor não identificado");
      const terminal = terminals.find((t) => t.id === posId);
      const s = await openShift(supplierId, seller, terminal);
      closingRef.current = false;
      setShift(s);
      return s;
    },
    [supplierId, seller, terminals],
  );

  const close = useCallback(
    async (note?: string) => {
      if (!shift || closingRef.current) return;
      closingRef.current = true;
      try {
        await api.post("/rpc/invoke", {
          name: "close_pos_shift",
          params: {
            _shift_id: shift.shift_id,
            _closing_note: note ?? null,
          },
        });
      } catch (e) {
        // Falhou — não ficou fechado, permite tentar outra vez.
        closingRef.current = false;
        throw e;
      }
      if (supplierId) saveShiftSession(supplierId, null);
      setShift(null);
      // Cada turno de vendedor é o ciclo de vida da sua sessão — fechar o
      // turno termina a sessão (o dono/próximo vendedor faz login de novo).
      clearSession("/auth?profile=fornecedor");
    },
    [shift, supplierId, clearSession],
  );

  return { shift, seller, terminals, loadingOptions, open, close };
}
