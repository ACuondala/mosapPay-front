import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

/** Filtros escolhidos na página (ids; vazio = todos). */
export type ReportFilters = {
  provinceId: string;
  municipalityId: string;
  ecaId: string;
  status: string;
  dateFrom?: Date;
  dateTo?: Date;
};

export type ReportFormat = "text" | "int" | "decimal" | "kz" | "pct";

export interface ReportColumn {
  key: string;
  label: string;
  format: ReportFormat;
}

export interface ReportInsight {
  level: "info" | "warning" | "success";
  title: string;
  text: string;
}

export interface ReportResult {
  type: string;
  title: string;
  group_by: "province" | "eca";
  date_filter: string | null;
  generated_at: string;
  generated_by: string;
  filters: string[];
  columns: ReportColumn[];
  rows: Array<Record<string, string | number> & { key: string; region: string }>;
  totals: Record<string, number>;
  summary: { label: string; value: number; format: ReportFormat }[];
  chart: { type: "bar" | "stacked"; series: { key: string; label: string }[] };
  insights: ReportInsight[];
}

export interface ReportFilterOptions {
  provinces: { id: string; name: string }[];
  municipalities: { id: string; name: string; province_id: string }[];
  ecas: { id: string; name: string; province_id: string; municipality_id: string }[];
  statuses: { value: string; total: number }[];
  types: { id: string; label: string; description: string; date_filter: string | null }[];
}

const ymd = (d?: Date) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : undefined;

/** Províncias, municípios, ECAs, estados e tipos de relatório (da API). */
export function useReportFilters() {
  return useQuery({
    queryKey: ["report-filters"],
    queryFn: async () => (await api.get<{ data: ReportFilterOptions }>("/reports/filters")).data,
    staleTime: 5 * 60_000,
  });
}

/** Relatório calculado na API (agregação, totais e análise automática). */
export function useReportData(reportType: string, filters: ReportFilters) {
  return useQuery({
    queryKey: ["report", reportType, filters.provinceId, filters.municipalityId, filters.ecaId, filters.status, ymd(filters.dateFrom), ymd(filters.dateTo)],
    queryFn: async () =>
      (
        await api.get<{ data: ReportResult }>(`/reports/${reportType}`, {
          province_id: filters.provinceId || undefined,
          municipality_id: filters.municipalityId || undefined,
          eca_id: filters.ecaId || undefined,
          status: filters.status || undefined,
          date_from: ymd(filters.dateFrom),
          date_to: ymd(filters.dateTo),
        })
      ).data,
    enabled: !!reportType,
    placeholderData: keepPreviousData,
    staleTime: 2 * 60_000,
  });
}
