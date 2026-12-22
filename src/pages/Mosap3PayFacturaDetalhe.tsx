import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { backofficeVendasApi } from "@/features/vendas/api";
import { FacturaDialog } from "@/features/vendas/FacturaDialog";

/** Backoffice: um documento fiscal (ligação directa), só consulta. */
const Mosap3PayFacturaDetalhe = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["backoffice-documento", id],
    queryFn: () => backofficeVendasApi.documento(id),
    enabled: !!id,
  });

  if (isLoading) return <LoadingState rows={6} />;
  if (isError) return <ErrorState onRetry={() => refetch()} description={(error as Error)?.message} />;

  const sincronizar = async () => {
    try {
      const actual = await backofficeVendasApi.sincronizarFactura(id);
      queryClient.setQueryData(["backoffice-documento", id], actual);
      void queryClient.invalidateQueries({ queryKey: ["facturas"] });
      toast.success(`Estado na AGT: ${actual.agt_status ?? "—"}`);
    } catch (e) {
      toast.error("Não foi possível sincronizar o documento", { description: (e as Error).message });
    }
  };

  return (
    <FacturaDialog
      factura={data ?? null}
      onClose={() => navigate("/mosap3pay/facturas")}
      onSincronizar={hasPermission("payments.manage") ? sincronizar : undefined}
    />
  );
};

export default Mosap3PayFacturaDetalhe;
