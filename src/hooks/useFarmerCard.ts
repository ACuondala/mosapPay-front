import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  farmerCardsApi,
  type FarmerCardItem,
  type FarmerCardLogItem,
  type FarmerCardPrint,
  type FarmerCardStatus,
} from "@/integrations/api/farmerCards";

export type FarmerCard = FarmerCardItem;
export type FarmerCardLog = FarmerCardLogItem;

/**
 * Cartão de identificação de um agricultor (pelo id/UUID da API). As regras
 * (um só cartão activo, token, transições e histórico) ficam no servidor.
 */
export function useFarmerCard(farmerId: string | undefined) {
  const queryClient = useQueryClient();
  const key = ["farmer-card", farmerId];

  const query = useQuery({
    queryKey: key,
    enabled: !!farmerId,
    queryFn: () => farmerCardsApi.forFarmer(farmerId!),
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["farmer-card", farmerId] });
    queryClient.invalidateQueries({ queryKey: ["farmer-cards"] });
  }, [queryClient, farmerId]);

  const card = query.data?.card && query.data.card.status !== "Revogado" ? query.data.card : null;

  const generate = useMutation({
    mutationFn: () => farmerCardsApi.generate(farmerId!),
    onSuccess: invalidate,
  });
  const status = useMutation({
    mutationFn: ({ newStatus, reason }: { newStatus: Exclude<FarmerCardStatus, "Gerado">; reason?: string }) =>
      farmerCardsApi.updateStatus(card!.id, newStatus, reason),
    onSuccess: invalidate,
  });
  const regenerate = useMutation({
    mutationFn: () => farmerCardsApi.regenerate(card!.id),
    onSuccess: invalidate,
  });

  return {
    card,
    print: (query.data?.print ?? null) as FarmerCardPrint | null,
    logs: query.data?.logs ?? [],
    loading: !!farmerId && query.isLoading,
    busy: generate.isPending || status.isPending || regenerate.isPending,
    generateCard: () => generate.mutateAsync(),
    updateStatus: (newStatus: Exclude<FarmerCardStatus, "Gerado">, reason?: string) =>
      status.mutateAsync({ newStatus, reason }),
    regenerateToken: () => regenerate.mutateAsync(),
    refetch: query.refetch,
  };
}
