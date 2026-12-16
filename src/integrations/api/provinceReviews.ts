import { api, type PaginatedResponse } from "./client";

export interface PhoneStats {
  total: number;
  valid: number;
  changed: number;
  stripped_244: number;
  stripped_leading_zero: number;
  padded_or_trimmed: number;
  invalid_prefix: number;
  too_short: number;
  empty: number;
}

export interface ReviewFile {
  name: string;
  bulk_plan_id: string | null;
  plan_name: string | null;
  row_count: number;
  success_count: number;
  total_amount: number;
  unit_amount: number | null;
  issues: { level: "error" | "warning"; field: string; message: string }[];
  phone_stats: PhoneStats;
  flagged: boolean;
  included: boolean;
}

export interface ReviewPayload {
  totals: { farmers: number; received: number; spent: number; balance: number; orphan_phones: number; ambiguous_rows: number };
  eca_rows: { eca: string; municipality: string | null; farmers: number; received: number; spent: number; balance: number }[];
  files: ReviewFile[];
  duplicate_checks: { kind: "same_upload" | "already_applied"; file_a: string; file_b: string; flagged_file: string; matching: number; reason: string }[];
  diff_rows: { file: string; rows: number; matched: number; matched_amount: number; orphans: number; orphans_amount: number }[];
  top_orphans: { phone: string; amount: number; files: string[]; already_orphan: boolean }[];
  phone_stats: { csv: PhoneStats; farmers: PhoneStats };
  blocked_files: string[];
}

export interface ApplySummary {
  files: string[];
  farmers_credited: number;
  credited_amount: number;
  orphan_phones: number;
  orphan_amount: number;
  credited_to_linked_orphans: number;
  auto_linked: number;
  auto_linked_amount: number;
  ambiguous: number;
  still_pending: number;
}

export interface ApiProvinceReview {
  id: string;
  province: { id: string; name: string };
  files: { name: string; bulk_plan_id: string | null; success_count: number; total_amount: number }[];
  confirmed_duplicates: string[];
  total_farmers: number;
  phones_normalized: number;
  matched_count: number;
  orphan_count: number;
  duplicate_pairs_count: number;
  total_csv_amount: number;
  total_matched_amount: number;
  total_orphan_amount: number;
  notes: string | null;
  generated_by: string | null;
  generated_at: string;
  applied_by: string | null;
  applied_at: string | null;
  applied_summary: ApplySummary | null;
  /** Só ao ver, gerar ou alterar. */
  payload?: ReviewPayload;
}

interface DataEnvelope<T> {
  data: T;
}

/** Os CSV são lidos e cruzados na API; aplicar é uma única operação no servidor. */
export const provinceReviewsApi = {
  list(params: { province_id?: string; page?: number } = {}): Promise<PaginatedResponse<ApiProvinceReview>> {
    return api.get<PaginatedResponse<ApiProvinceReview>>("/province-reviews", params);
  },
  async show(id: string): Promise<ApiProvinceReview> {
    return (await api.get<DataEnvelope<ApiProvinceReview>>(`/province-reviews/${id}`)).data;
  },
  async generate(input: { province_id: string; files: File[]; confirmed_duplicates?: string[]; notes?: string }): Promise<ApiProvinceReview> {
    const form = new FormData();
    form.append("province_id", input.province_id);
    input.files.forEach((file) => form.append("files[]", file));
    (input.confirmed_duplicates ?? []).forEach((name) => form.append("confirmed_duplicates[]", name));
    if (input.notes) form.append("notes", input.notes);
    return (await api.post<DataEnvelope<ApiProvinceReview>>("/province-reviews", form)).data;
  },
  async update(id: string, payload: { confirmed_duplicates?: string[]; notes?: string | null }): Promise<ApiProvinceReview> {
    return (await api.patch<DataEnvelope<ApiProvinceReview>>(`/province-reviews/${id}`, payload)).data;
  },
  async apply(id: string): Promise<{ summary: ApplySummary; review: ApiProvinceReview }> {
    const res = await api.post<{ data: ApplySummary; review: ApiProvinceReview }>(`/province-reviews/${id}/apply`);
    return { summary: res.data, review: res.review };
  },
  remove(id: string): Promise<void> {
    return api.delete(`/province-reviews/${id}`);
  },
};
