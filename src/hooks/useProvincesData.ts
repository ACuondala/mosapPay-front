import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

export interface ProvinceOverview {
  id: string;
  name: string;
  slug: string | null;
  capital: string | null;
  municipalities_count: number;
  ecas_count: number;
  farmers_count: number;
  municipality_names: string[];
}

export interface ProvincesOverviewResponse {
  data: ProvinceOverview[];
  totals: { provinces: number; municipalities: number; ecas: number; farmers: number };
  meta: { can_manage: boolean };
}

export interface ProvinceMunicipality {
  id: string;
  name: string;
  ecas_count: number;
  farmers_count: number;
}

export interface ProvinceEca {
  id: string;
  name: string;
  municipality_id: string;
  municipality: string | null;
  village: string | null;
  technician: string | null;
  technician_phone: string | null;
  status: string;
  total_area: number | null;
  active_cycles: number;
  farmers_count: number;
}

export interface ProvinceDetails {
  province: { id: string; name: string; slug: string | null; capital: string | null };
  municipalities: ProvinceMunicipality[];
  ecas: ProvinceEca[];
  farmers_without_eca: number;
}

export interface ProvincesExport {
  municipalities: (ProvinceMunicipality & { province: string })[];
  ecas: (ProvinceEca & { province: string })[];
}

const KEY = ["provinces-management"];

/** Províncias com nº de municípios, ECAs e agricultores (calculado na API). */
export function useProvincesOverview() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<ProvincesOverviewResponse>("/provinces/management"),
    staleTime: 60_000,
  });
}

/** Municípios e ECAs de uma província, com agricultores. */
export function useProvinceDetails(provinceId: string | null) {
  return useQuery({
    queryKey: [...KEY, provinceId],
    queryFn: async () => (await api.get<{ data: ProvinceDetails }>(`/provinces/${provinceId}/management`)).data,
    enabled: !!provinceId,
  });
}

export async function fetchProvincesExport(): Promise<ProvincesExport> {
  return (await api.get<{ data: ProvincesExport }>("/provinces/management/export")).data;
}

/** Escrita de municípios e ECAs; a API valida e audita. */
export function useProvinceMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: KEY });

  return {
    addMunicipality: useMutation({
      mutationFn: (p: { province_id: string; name: string }) => api.post("/municipalities", p),
      onSuccess: invalidate,
    }),
    renameMunicipality: useMutation({
      mutationFn: (p: { id: string; name: string }) => api.patch(`/municipalities/${p.id}`, { name: p.name }),
      onSuccess: invalidate,
    }),
    deleteMunicipality: useMutation({
      mutationFn: (id: string) => api.delete(`/municipalities/${id}`),
      onSuccess: invalidate,
    }),
    addEca: useMutation({
      mutationFn: (p: { municipality_id: string; name: string; village?: string; technician?: string; technician_phone?: string }) =>
        api.post("/ecas", p),
      onSuccess: invalidate,
    }),
  };
}
