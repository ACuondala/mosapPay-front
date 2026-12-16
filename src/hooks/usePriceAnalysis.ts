import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

export interface PriceAlertReview {
  id: string;
  product_id: string;
  supplier_id: string;
  reviewed_price: number;
  reviewed_by: string;
  reviewer_name: string | null;
  notes: string | null;
  reviewed_at: string;
}

export function usePriceAlertReviews() {
  return useQuery({
    queryKey: ["price-alert-reviews"],
    queryFn: async () => {
      const res = await api.get<{ data: PriceAlertReview[] }>("/price-reviews");
      return res.data ?? [];
    },
    staleTime: 30_000,
  });
}

export function useUpsertPriceAlertReview() {
  const qc = useQueryClient();

  return useMutation({
    // O preço revisto é o preço actual do produto, lido pela API.
    mutationFn: async (payload: { product_id: string; notes?: string | null }) => {
      const res = await api.put<{ data: PriceAlertReview[] }>("/price-reviews", {
        product_ids: [payload.product_id],
        notes: payload.notes ?? null,
      });
      return res.data ?? [];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["price-alert-reviews"] }),
  });
}

export function useDeletePriceAlertReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/price-reviews/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["price-alert-reviews"] }),
  });
}

export interface PriceAlertRow {
  product_key: string;
  product_id: string;
  product_name: string;
  category: string;
  unit: string;
  supplier_id: string;
  supplier_name: string;
  current_price: number;
  avg_price: number;
  median_price: number;
  min_price: number;
  max_price: number;
  stddev_price: number;
  suppliers_count: number;
  deviation_pct: number;
  severity: "alta" | "media" | "baixa" | "normal";
  last_changed_at: string | null;
}

export interface AbruptChangeRow {
  id: string;
  product_id: string;
  product_name: string;
  unit: string | null;
  supplier_id: string | null;
  supplier_name: string;
  previous_price: number;
  new_price: number;
  delta: number;
  /** null quando o preço anterior era 0 (primeiro preço). */
  change_pct: number | null;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

export function usePriceAnalysis(params?: {
  minSuppliers?: number;
  highPct?: number;
  mediumPct?: number;
}) {
  const minSuppliers = params?.minSuppliers ?? 3;
  const highPct = params?.highPct ?? 40;
  const mediumPct = params?.mediumPct ?? 25;

  return useQuery({
    queryKey: ["price-analysis", minSuppliers, highPct, mediumPct],
    queryFn: async () => {
      const res = await api.get<{ data: PriceAlertRow[] }>("/price-analysis", {
        min_suppliers: minSuppliers,
        high_pct: highPct,
        medium_pct: mediumPct,
      });
      return res.data ?? [];
    },
    staleTime: 60_000,
  });
}

export function useBatchUpsertPriceAlertReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { product_ids: string[]; notes?: string | null }) => {
      const res = await api.put<{ data: PriceAlertReview[] }>("/price-reviews", {
        product_ids: payload.product_ids,
        notes: payload.notes ?? null,
      });
      return res.data ?? [];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["price-alert-reviews"] }),
  });
}

export function useAbruptPriceChanges(params?: { days?: number; thresholdPct?: number }) {
  const days = params?.days ?? 90;
  const thresholdPct = params?.thresholdPct ?? 25;

  return useQuery({
    queryKey: ["abrupt-price-changes", days, thresholdPct],
    queryFn: async () => {
      const res = await api.get<{ data: AbruptChangeRow[] }>("/price-analysis/changes", {
        days,
        threshold_pct: thresholdPct,
      });
      return res.data ?? [];
    },
    staleTime: 60_000,
  });
}

/** Histórico de preço de um produto (mais antigo primeiro). */
export function usePriceHistory(productId: string | null) {
  return useQuery({
    queryKey: ["price-history", productId],
    enabled: !!productId,
    queryFn: async () => {
      const res = await api.get<{ data: AbruptChangeRow[] }>(`/supplier-products/${productId}/price-history`);
      return res.data ?? [];
    },
  });
}

export interface PriceAlertNotifyResult {
  alerts_evaluated: number;
  notifications_created: number;
  alerts_skipped: number;
}

/** Notifica os gestores dos alertas altos (a API evita repetir em 24h). */
export function useNotifyPriceAlerts() {
  return useMutation({
    mutationFn: async (params: { minSuppliers: number; highPct: number; mediumPct: number }) => {
      const res = await api.post<{ data: PriceAlertNotifyResult }>("/price-analysis/notify", {
        min_suppliers: params.minSuppliers,
        high_pct: params.highPct,
        medium_pct: params.mediumPct,
      });
      return res.data;
    },
  });
}
