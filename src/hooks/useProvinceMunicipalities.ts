import { useState, useEffect } from "react";
import { fetchAllApiPages } from "@/integrations/api/client";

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

export function useProvinceMunicipalities(selectedProvinceId?: string) {
  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [municipalities, setMunicipalities] = useState<MunicipalityOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchAllApiPages<ProvinceOption>("/province", { order_by: "name" }).then((data) => {
      if (!cancelled) {
        setProvinces(data);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedProvinceId) {
      setMunicipalities([]);
      return;
    }
    let cancelled = false;
    fetchAllApiPages<MunicipalityOption>("/municipality", { province_id: selectedProvinceId, order_by: "name" }).then((data) => {
      if (!cancelled) setMunicipalities(data);
    });
    return () => { cancelled = true; };
  }, [selectedProvinceId]);

  return { provinces, municipalities, loading };
}
