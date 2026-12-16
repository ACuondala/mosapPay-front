import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

export type InferenceSource = "shared_bi" | "same_phone" | "single_eca" | "phone_neighbor_cluster";

export interface EcaSuggestion {
  eca_id: string;
  eca: string | null;
  source: InferenceSource;
  /** 0–100. Nos vizinhos é a taxa de acerto medida pela API (ver calibration). */
  confidence: number;
  votes: number | null;
  total_neighbors: number | null;
  min_phone_distance: number | null;
  calibration_sample: number | null;
  alternatives: { eca_id: string; eca: string | null; votes: number }[];
}

export interface LocationInference {
  farmer_id: string;
  code: string;
  full_name: string;
  phone: string | null;
  municipality_id: string;
  municipality: string;
  province_id: string;
  province: string;
  field: "eca";
  suggestion: EcaSuggestion | null;
  rejected: boolean;
}

export interface LocationInferencesResponse {
  data: LocationInference[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    batch_min_confidence: number;
    batch_eligible: number;
  };
  stats: { pending: number; with_suggestion: number; high_confidence: number; rejected: number };
  provinces: { id: string; name: string }[];
  calibration: { bucket: string; sample: number; accuracy: number }[];
}

export interface LocationInferenceFilters {
  includeRejected: boolean;
  provinceId: string;
  minConfidence: number;
  withSuggestion: "all" | "yes" | "no";
  search: string;
  page: number;
  perPage: number;
}

export interface AcceptResult {
  applied: number;
  skipped: { farmer_id: string; reason: "not_found" | "no_suggestion" | "low_confidence" | "stale" }[];
}

const KEY = ["location-inferences"] as const;

/** Sugestões de ECA: a API calcula (com cache), filtra e pagina. */
export function useLocationInferences(f: LocationInferenceFilters) {
  return useQuery({
    queryKey: [...KEY, f],
    queryFn: () =>
      api.get<LocationInferencesResponse>("/location-inferences", {
        include_rejected: f.includeRejected ? 1 : 0,
        province_id: f.provinceId === "all" ? undefined : f.provinceId,
        min_confidence: f.minConfidence || undefined,
        with_suggestion: f.withSuggestion === "all" ? undefined : f.withSuggestion === "yes" ? 1 : 0,
        search: f.search.trim() || undefined,
        page: f.page,
        per_page: f.perPage,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useLocationInferenceActions() {
  const qc = useQueryClient();
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["farmers"] });
    qc.invalidateQueries({ queryKey: ["farmer-anomalies"] });
  };

  const accept = useMutation({
    mutationFn: async (body: { farmer_ids: string[] } | { all_eligible: true }) =>
      (await api.post<{ data: AcceptResult }>("/location-inferences/accept", body)).data,
    onSuccess,
  });
  const reject = useMutation({
    mutationFn: ({ farmerId, notes }: { farmerId: string; notes?: string }) =>
      api.post<void>(`/location-inferences/${farmerId}/reject`, { notes: notes || null }),
    onSuccess,
  });
  const restore = useMutation({
    mutationFn: (farmerId: string) => api.delete<void>(`/location-inferences/${farmerId}/reject`),
    onSuccess,
  });
  const assign = useMutation({
    mutationFn: ({ farmerId, municipalityId, ecaId }: { farmerId: string; municipalityId: string; ecaId: string }) =>
      api.post(`/location-inferences/${farmerId}/assign`, { municipality_id: municipalityId, eca_id: ecaId }),
    onSuccess,
  });

  return { accept, reject, restore, assign };
}
