import { useEffect, useState, useCallback } from "react";
import { patecsApi, type ApiPatecCatalog } from "@/integrations/api/patecs";

/** PATEC do catálogo, com as culturas em texto ("Milho + Feijão") para mostrar. */
export interface Patec extends Omit<ApiPatecCatalog, "cultures"> {
  cultures: string | null;
}

export function toPatec(p: ApiPatecCatalog): Patec {
  return { ...p, cultures: p.cultures?.length ? p.cultures.join(" + ") : null };
}

export function usePatecs(opts: { activeOnly?: boolean } = {}) {
  const [patecs, setPatecs] = useState<Patec[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPatecs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPatecs((await patecsApi.list(opts.activeOnly)).map(toPatec));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar PATECs");
    } finally {
      setLoading(false);
    }
  }, [opts.activeOnly]);

  useEffect(() => { fetchPatecs(); }, [fetchPatecs]);

  return { patecs, loading, error, refetch: fetchPatecs };
}
