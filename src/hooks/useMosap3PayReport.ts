import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError } from "@/integrations/api/client";
import { mosap3payReportsApi, type Mosap3PayReportParams } from "@/integrations/api/mosap3payReports";

/** 404 = o módulo de vendas ainda não existe na API: não vale a pena repetir. */
export const isNotAvailable = (err: unknown) => err instanceof ApiError && err.status === 404;

const retry = (count: number, err: unknown) => !isNotAvailable(err) && count < 2;

export function useMosap3PayReportFilters() {
  return useQuery({
    queryKey: ["mosap3pay-reports", "filters"],
    queryFn: mosap3payReportsApi.filters,
    staleTime: 10 * 60_000,
    retry,
  });
}

export function useMosap3PayReport(params: Mosap3PayReportParams, enabled = true) {
  return useQuery({
    queryKey: ["mosap3pay-reports", "report", params],
    queryFn: () => mosap3payReportsApi.report(params),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    enabled,
    retry,
  });
}
