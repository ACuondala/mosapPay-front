import { useEffect, useState, useCallback, useMemo } from "react";
import { seasonsApi, type ApiSeason } from "@/integrations/api/patecs";

export type Season = ApiSeason;

export interface PatecSeasonLink {
  patec_id: string;
  season_id: string;
}

export function useSeasons() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      setSeasons(await seasonsApi.list());
    } catch {
      // Sem acesso (patecs.view) ou API indisponível: a página funciona sem períodos.
      setSeasons([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const links = useMemo<PatecSeasonLink[]>(
    () => seasons.flatMap((s) => s.patec_ids.map((patec_id) => ({ patec_id, season_id: s.id }))),
    [seasons],
  );

  return { seasons, links, loading, refetch: fetchAll };
}
