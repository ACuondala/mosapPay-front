import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { farmersApi, type FarmerFilters, type FarmerPayload } from "@/integrations/api/farmers";
import { lookupsApi } from "@/integrations/api/lookups";
import { useAuth } from "@/hooks/useAuth";

export const FARMERS_KEY = ["farmers"] as const;

/** Página de agricultores visíveis para o utilizador (a API aplica o acesso). */
export const useFarmers = (filters: FarmerFilters) => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: [...FARMERS_KEY, "list", filters],
    queryFn: () => farmersApi.list(filters),
    enabled: !!user && authReady,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
};

export const useFarmer = (id: string | undefined) => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: [...FARMERS_KEY, "detail", id],
    queryFn: () => farmersApi.get(id!),
    enabled: !!id && !!user && authReady,
  });
};

/** Invalida listas e detalhes depois de qualquer escrita. */
const useInvalidateFarmers = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: FARMERS_KEY });
};

export const useCreateFarmer = () => {
  const invalidate = useInvalidateFarmers();
  return useMutation({ mutationFn: farmersApi.create, onSuccess: invalidate });
};

export const useUpdateFarmer = () => {
  const invalidate = useInvalidateFarmers();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: FarmerPayload }) => farmersApi.update(id, payload),
    onSuccess: invalidate,
  });
};

export const useRemoveFarmer = () => {
  const invalidate = useInvalidateFarmers();
  return useMutation({ mutationFn: farmersApi.remove, onSuccess: invalidate });
};

export const useRestoreFarmer = () => {
  const invalidate = useInvalidateFarmers();
  return useMutation({ mutationFn: farmersApi.restore, onSuccess: invalidate });
};

// ─── Listas de referência ──────────────────────────────────────────────────

/** Províncias com as suas ECAs. */
export const useProvinceOptions = () =>
  useQuery({ queryKey: ["lookups", "provinces"], queryFn: lookupsApi.provinces, staleTime: 10 * 60 * 1000 });

export const useMunicipalityOptions = (provinceId: string | undefined) =>
  useQuery({
    queryKey: ["lookups", "municipalities", provinceId],
    queryFn: () => farmersApi.municipalities(provinceId),
    enabled: !!provinceId,
    staleTime: 10 * 60 * 1000,
  });

export const usePatecOptions = (activeOnly = true) =>
  useQuery({
    queryKey: ["lookups", "patecs", activeOnly],
    queryFn: () => farmersApi.patecs(activeOnly),
    staleTime: 10 * 60 * 1000,
  });
