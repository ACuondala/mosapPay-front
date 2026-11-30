import { useCallback, useEffect, useState } from "react";
import { farmerProfileApi, type FarmerProfileData } from "@/integrations/api/farmerProfile";

/**
 * Perfil completo do agricultor, já calculado pela API. `refetch` volta a
 * pedi-lo depois de um registo ser criado, alterado ou apagado.
 */
export function useFarmerProfile(farmerId: string | undefined) {
  const [profile, setProfile] = useState<FarmerProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const refetch = useCallback(() => setFetchKey((k) => k + 1), []);

  useEffect(() => {
    if (!farmerId) {
      setProfile(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    // Só o primeiro carregamento mostra o esqueleto; os seguintes trocam os dados.
    if (fetchKey === 0) setLoading(true);
    farmerProfileApi.get(farmerId)
      .then((data) => { if (!cancelled) { setProfile(data); setError(null); } })
      .catch((err) => { if (!cancelled) setError(err); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [farmerId, fetchKey]);

  return { profile, loading, error, refetch };
}
