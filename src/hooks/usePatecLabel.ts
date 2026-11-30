import { useMemo } from "react";
import { usePatecs, type Patec } from "./usePatecs";

/**
 * Formato unificado de nome de PATEC em todo o sistema.
 * Espelha o que /patec (PatecsTab) mostra: `{code} — {cultures || name}`.
 */
export function formatPatecLabel(p: Patec | undefined | null, fallback?: string) {
  if (!p) return fallback ?? "PATEC";
  const desc = (p.cultures || p.name || "").trim();
  return desc ? `${p.code} — ${desc}` : p.code;
}

/**
 * Hook utilitário: devolve a lista de PATECs activos + helpers para mostrar/
 * encontrar pacotes em qualquer ecrã (POS, Perfil, Agricultores, etc.).
 *
 * Garante que o que aparece é exactamente o catálogo `/patec`.
 */
export function usePatecLabel(opts: { activeOnly?: boolean } = { activeOnly: true }) {
  const { patecs, loading, refetch } = usePatecs({ activeOnly: opts.activeOnly });

  // legacy_number chega do backend como decimal (ex.: "9.00"); farmer.patec,
  // pos_sale.patec_number, etc. também. Normaliza qualquer forma (9, "9",
  // "9.00") para o mesmo inteiro, para chaves/lookups consistentes.
  const toLegacyKey = (n: number | string | null | undefined): number | null => {
    if (n === null || n === undefined || n === "") return null;
    const k = Math.trunc(Number(n));
    return Number.isFinite(k) ? k : null;
  };

  const byLegacy = useMemo(() => {
    const m = new Map<number, Patec>();
    for (const p of patecs) {
      const k = toLegacyKey(p.legacy_number as number | string | null);
      if (k != null) m.set(k, p);
    }
    return m;
  }, [patecs]);

  const byCode = useMemo(() => {
    const m = new Map<string, Patec>();
    for (const p of patecs) m.set(p.code, p);
    return m;
  }, [patecs]);

  const labelByLegacy = (n: number | string | null | undefined): string => {
    const k = toLegacyKey(n);
    if (k == null) return "Sem PATEC";
    return formatPatecLabel(byLegacy.get(k), `PATEC ${k}`);
  };

  const labelByCode = (code: string | null | undefined): string => {
    if (!code) return "Sem PATEC";
    return formatPatecLabel(byCode.get(code), code);
  };

  return { patecs, loading, refetch, byLegacy, byCode, labelByLegacy, labelByCode };
}
