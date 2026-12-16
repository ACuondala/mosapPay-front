import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { patecsApi } from "@/integrations/api/patecs";

/**
 * Agricultores sem PATEC (badge do menu). A API conta só os que o
 * utilizador vê; sem patecs.view não há pedido nem badge.
 */
export const usePatecPendingCount = () => {
  const { user, authReady, hasPermission } = useAuth();
  const allowed = hasPermission("patecs.view");

  return useQuery({
    queryKey: ["patec-pending-count", user?.id],
    queryFn: async () => (await patecsApi.summary()).unassigned,
    enabled: !!user && authReady && allowed,
    refetchInterval: authReady && allowed ? 5 * 60 * 1000 : false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
};
