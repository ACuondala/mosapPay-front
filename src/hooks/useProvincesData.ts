import { useState, useEffect, useCallback } from "react";
import { api, fetchAllApiPages } from "@/integrations/api/client";

export interface DbProvince {
  id: string;
  name: string;
  slug: string;
  capital: string;
}

export interface DbMunicipality {
  id: string;
  name: string;
  province_id: string;
}

export interface DbSchool {
  id: string;
  name: string;
  province_id: string;
  municipality_id: string;
  village: string | null;
  technician: string | null;
  technician_phone: string | null;
  status: string;
  total_farmers: number | string;
  total_area: string | null;
  active_cycles: number;
  created_at: string;
  municipality?: DbMunicipality;
}

export function useProvincesData() {
  const [provinces, setProvinces] = useState<DbProvince[]>([]);
  const [municipalities, setMunicipalities] = useState<DbMunicipality[]>([]);
  const [schools, setSchools] = useState<DbSchool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prov, mun, sch] = await Promise.all([
        fetchAllApiPages<DbProvince>("/province", { order_by: "name" }),
        fetchAllApiPages<DbMunicipality>("/municipality", { order_by: "name" }),
        fetchAllApiPages<DbSchool>("/school", { order_by: "name" }),
      ]);
      setProvinces(prov);
      setMunicipalities(mun);
      setSchools(sch);
    } catch (err) {
      console.error("[useProvincesData] Failed to load:", err);
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Listen for sync events to refetch
  useEffect(() => {
    const handler = () => {
      fetchAll();
    };
    window.addEventListener("mosap3-sync", handler);
    return () => window.removeEventListener("mosap3-sync", handler);
  }, [fetchAll]);

  const getMunicipalitiesByProvince = useCallback(
    (provinceId: string) => municipalities.filter((m) => m.province_id === provinceId),
    [municipalities]
  );

  const getSchoolsByProvince = useCallback(
    (provinceId: string) => schools.filter((s) => s.province_id === provinceId),
    [schools]
  );

  // ─── Offline-aware mutations ─────────────────────────────────────────────

  const addMunicipality = async (name: string, provinceId: string) => {
    const data = await api.post<{ data: DbMunicipality }>("/municipality", { name, province_id: provinceId });
    setMunicipalities((prev) => [...prev, data.data]);
    return data.data;
  };

  const updateMunicipality = async (id: string, name: string) => {
    await api.patch(`/municipality/${id}`, { name });
    setMunicipalities((prev) => prev.map((m) => (m.id === id ? { ...m, name } : m)));
  };

  const deleteMunicipality = async (id: string) => {
    await api.delete(`/municipality/${id}`);
    setMunicipalities((prev) => prev.filter((m) => m.id !== id));
  };

  const addSchool = async (school: {
    name: string; province_id: string; municipality_id: string;
    village?: string; technician?: string; technician_phone?: string;
  }) => {
    const data = await api.post<{ data: DbSchool }>("/school", school);
    setSchools((prev) => [...prev, data.data]);
    return data.data;
  };

  const deleteSchool = async (id: string) => {
    await api.delete(`/school/${id}`);
    setSchools((prev) => prev.filter((s) => s.id !== id));
  };

  return {
    provinces,
    municipalities,
    schools,
    loading,
    error,
    getMunicipalitiesByProvince,
    getSchoolsByProvince,
    addMunicipality,
    updateMunicipality,
    deleteMunicipality,
    addSchool,
    deleteSchool,
    refetch: fetchAll,
  };
}
