import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useAuth } from "@/hooks/useAuth";
import { dashboardApi } from "@/integrations/api/dashboard";

export const DASHBOARD_KEY = ["dashboard"] as const;

const day = (d?: Date) => (d ? format(d, "yyyy-MM-dd") : undefined);

/**
 * Painel inicial. O período só é enviado completo (início e fim); a API
 * aplica o âmbito do utilizador (províncias/ECAs) e devolve os totais.
 */
export function useDashboard(period: { from?: Date; to?: Date } = {}) {
  const { user, authReady } = useAuth();
  const from = period.from && period.to ? day(period.from) : undefined;
  const to = period.from && period.to ? day(period.to) : undefined;

  return useQuery({
    queryKey: [...DASHBOARD_KEY, user?.id, from, to],
    queryFn: () => dashboardApi.overview({ date_from: from, date_to: to }),
    enabled: !!user && authReady,
    staleTime: 60 * 1000,
    placeholderData: (prev) => prev,
  });
}
