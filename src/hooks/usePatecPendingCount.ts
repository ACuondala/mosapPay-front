import { useQuery } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import { resolveScope } from "@/lib/farmerScope";

export const usePatecPendingCount = () => {
  const { user, roles, authReady } = useAuth();

  return useQuery({
    queryKey: ["patec-pending-count", user?.id, roles.join(",")],
    queryFn: async () => {
      if (!user) return 0;
      const scope = await resolveScope(user.id, roles);
      const params: Record<string, string | number | boolean> = {
        patec_is: "null",
        per_page: 1,
      };
      if (scope.scope === "province" && scope.provinces.length) {
        params["province_in"] = scope.provinces.join(",");
      } else if (scope.scope === "eca" && scope.ecas.length) {
        params["school_in"] = scope.ecas.join(",");
      }
      const res = await api.get<{ meta: { total: number } }>("/farmer", params);
      return res.meta?.total ?? 0;
    },
    enabled: !!user && authReady,
    refetchInterval: authReady ? 5 * 60 * 1000 : false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
};
