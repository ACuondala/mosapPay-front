import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { backofficeVendasApi } from "@/features/vendas/api";
import { FacturaDialog } from "@/features/vendas/FacturaDialog";

/** Backoffice: um documento fiscal (ligação directa), só consulta. */
const Mosap3PayFacturaDetalhe = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["backoffice-documento", id],
    queryFn: () => backofficeVendasApi.documento(id),
    enabled: !!id,
  });

  if (isLoading) return <LoadingState rows={6} />;
  if (isError) return <ErrorState onRetry={() => refetch()} description={(error as Error)?.message} />;

  return <FacturaDialog factura={data ?? null} onClose={() => navigate("/mosap3pay/facturas")} />;
};

export default Mosap3PayFacturaDetalhe;
