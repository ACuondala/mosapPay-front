import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsApi, type SettingValue } from "@/integrations/api/settings";
import { useAuth } from "@/hooks/useAuth";

const SETTINGS_KEY = ["settings"] as const;

export const useSettings = () => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: settingsApi.list,
    enabled: !!user && authReady,
    staleTime: 5 * 60 * 1000,
  });
};

/** Valor atual de uma configuração (o da API, que já inclui o defeito). */
export const useSetting = (key: string): SettingValue | undefined => {
  const { data } = useSettings();
  return data?.find((s) => s.key === key)?.value;
};

export const useSettingsOverview = (enabled = true) => {
  const { user, authReady } = useAuth();

  return useQuery({
    queryKey: [...SETTINGS_KEY, "overview"],
    queryFn: settingsApi.overview,
    enabled: enabled && !!user && authReady,
  });
};

export const useUpdateSettings = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: settingsApi.update,
    onSuccess: (settings) => qc.setQueryData(SETTINGS_KEY, settings),
  });
};
