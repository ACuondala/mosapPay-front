import { useEffect } from "react";
import { Outlet, Navigate, useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ApiError, getErrorMessage } from "@/integrations/api/client";
import { supplierPortalApi } from "@/integrations/api/supplierPortal";
import type { PortalOutletContext } from "./portalContext";
import { PORTAL_KEY } from "@/components/fornecedores/catalogSource";
import { ErrorState } from "@/components/ui/error-state";
import { useAuth } from "@/hooks/useAuth";
import { LogOut } from "lucide-react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import AppTopbar from "@/components/AppTopbar";
import OnlineStatusBanner from "@/components/OnlineStatusBanner";
import PageTransition from "@/components/PageTransition";
import PortalSidebar from "./PortalSidebar";
import { PORTAL_ROUTE_LABELS } from "./portalNav";
import { Button } from "@/components/ui/button";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { toast } from "sonner";


const FornecedorLayout = () => {
  const { user, authReady, clearSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const logout = () => clearSession("/auth?profile=fornecedor");

  // A empresa e o papel (fornecedor ou vendedor) vêm da API do portal.
  const portalQuery = useQuery({
    queryKey: [...PORTAL_KEY, "me", user?.id],
    queryFn: supplierPortalApi.me,
    enabled: authReady && !!user,
    retry: (count, err) => !(err instanceof ApiError && err.status === 403) && count < 2,
  });
  const portal = portalQuery.data ?? null;
  const supplier = portal?.supplier ?? null;
  const isSeller = portal?.role === "vendedor";

  useEffect(() => {
    if (authReady && !user) navigate("/auth?profile=fornecedor");
  }, [authReady, user, navigate]);

  // Conta que não é de fornecedor nem de vendedor: volta ao login.
  useEffect(() => {
    if (portalQuery.error instanceof ApiError && portalQuery.error.status === 403) {
      toast.error(getErrorMessage(portalQuery.error));
      logout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalQuery.error]);

  const handleLogout = () => { logout(); };

  if (!authReady || portalQuery.isLoading) return <div className="min-h-screen flex items-center justify-center"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  if (portalQuery.isError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <ErrorState error={portalQuery.error} onRetry={() => portalQuery.refetch()} title="Não foi possível abrir o portal do fornecedor" />
      </div>
    );
  }

  if (supplier && supplier.status !== "ativo") {
    const pending = supplier.status === "pendente";
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-md">
          <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.supplierPending} />
          <h1 className="text-xl font-bold font-heading">{pending ? "Aguarde pela validação" : "Empresa inativa"}</h1>
          <p className="text-muted-foreground">
            {pending
              ? "A sua empresa está a aguardar aprovação pela equipa MOSAP3. Será notificado por e-mail quando for aprovada."
              : "A sua empresa está inativa na plataforma. Contacte a equipa MOSAP3 para a reativar."}
          </p>
          <Button variant="outline" onClick={handleLogout}><LogOut className="h-4 w-4 mr-2" /> Sair</Button>
        </div>
      </div>
    );
  }

  // Vendedor: só vê o kiosk de venda, nunca o resto do portal (Catálogo,
  // Facturas, etc.) — sem barra lateral. Sair (e fechar turno) faz-se a
  // partir do próprio ecrã de venda (ShiftGate).
  if (isSeller) {
    if (location.pathname !== "/fornecedor/pos/venda") {
      return <Navigate to="/fornecedor/pos/venda" replace />;
    }
    return (
      <div className="min-h-screen">
        <Outlet context={{ supplier, isSeller, portal } satisfies PortalOutletContext} />
      </div>
    );
  }

  // Mesma estrutura do backoffice (AppLayout): barra lateral recolhível,
  // barra de topo com breadcrumb e utilizador, conteúdo centrado.
  return (
    <SidebarProvider defaultOpen>
      <div className="min-h-screen flex w-full bg-background">
        <PortalSidebar supplierName={supplier?.name} />
        <SidebarInset className="flex flex-col min-w-0">
          <AppTopbar
            basePath="/fornecedor"
            labels={PORTAL_ROUTE_LABELS}
            showNotifications={false}
            userMenu={{ profilePath: "/fornecedor/perfil", profileLabel: "Perfil da empresa", logoutRedirect: "/auth?profile=fornecedor" }}
          />
          <main className="flex-1 w-full">
            <div className="mx-auto w-full max-w-[1600px] px-4 md:px-6 lg:px-8 py-5 md:py-6">
              <PageTransition>
                <Outlet context={{ supplier, isSeller, portal } satisfies PortalOutletContext} />
              </PageTransition>
            </div>
          </main>
        </SidebarInset>
        <OnlineStatusBanner />
      </div>
    </SidebarProvider>
  );
};

export default FornecedorLayout;
