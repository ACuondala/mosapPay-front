import { useState, useEffect } from "react";
import { lookupsApi } from "@/integrations/api/lookups";
import { farmersApi } from "@/integrations/api/farmers";

export interface ProvinceOption {
  id: string;
  name: string;
  slug: string;
}

export interface MunicipalityOption {
  id: string;
  name: string;
  province_id: string;
}

/** Províncias (GET /provinces) e os municípios da província escolhida (GET /municipalities). */
export function useProvinceMunicipalities(selectedProvinceId?: string) {
  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [municipalities, setMunicipalities] = useState<MunicipalityOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    lookupsApi.provinces()
      .then((data) => {
        if (cancelled) return;
        setProvinces(
          data
            .map((p) => ({ id: p.id, name: p.name, slug: (p as { slug?: string | null }).slug ?? "" }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt")),
        );
      })
      .catch(() => { if (!cancelled) setProvinces([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedProvinceId) {
      setMunicipalities([]);
      return;
    }
    let cancelled = false;
    farmersApi.municipalities(selectedProvinceId)
      .then((data) => {
        if (cancelled) return;
        setMunicipalities(
          data
            .map((m) => ({ id: m.id, name: m.name, province_id: m.province_id }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt")),
        );
      })
      .catch(() => { if (!cancelled) setMunicipalities([]); });
    return () => { cancelled = true; };
  }, [selectedProvinceId]);

  return { provinces, municipalities, loading };
}
