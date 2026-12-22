import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import EscolasCampo from "@/pages/EscolasCampo";
import EscolasAuditoria from "@/pages/EscolasAuditoria";
import EscolaDetalhe from "@/pages/EscolaDetalhe";
import ProvinciaEscolas from "@/pages/ProvinciaEscolas";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import AppLayout from "@/components/AppLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import RoleGuard from "@/components/RoleGuard";
import Auth from "@/pages/Auth";
import DefinirPassword from "@/pages/DefinirPassword";
import Dashboard from "@/pages/Dashboard";
import Agricultores from "@/pages/Agricultores";
import CartoesId from "@/pages/CartoesId";
import CartaoIdLote from "@/pages/CartaoIdLote";
import VerificacaoCartao from "@/pages/VerificacaoCartao";

import Transacoes from "@/pages/Transacoes";
import Utilizadores from "@/pages/Utilizadores";
import Perfis from "@/pages/Perfis";
import MeuPerfil from "@/pages/MeuPerfil";
import Incentivos from "@/pages/Incentivos";

import Parcelas from "@/pages/Parcelas";
import Producao from "@/pages/Producao";
import FarmerProfile from "@/pages/FarmerProfile";
import FichaProdutor from "@/pages/FichaProdutor";
import FichaEscola from "@/pages/FichaEscola";
import Instalar from "@/pages/Instalar";
import Relatorios from "@/pages/Relatorios";
import Configuracoes from "@/pages/Configuracoes";
import GestaoProvincias from "@/pages/GestaoProvincias";
import Patec from "@/pages/Patec";
import TelefonesOrfaos from "@/pages/TelefonesOrfaos";
import RevisaoProvincias from "@/pages/RevisaoProvincias";
import RevisaoInferencias from "@/pages/RevisaoInferencias";
import RelatorioSnapshots from "@/pages/RelatorioSnapshots";
import Mosap3Pay from "@/pages/Mosap3Pay";
import Mosap3PayFornecedores from "@/pages/Mosap3PayFornecedores";
import Notificacoes from "@/pages/Notificacoes";
import Mosap3PayVendas from "@/pages/Mosap3PayVendas";
import Mosap3PayPainelVendas from "@/pages/Mosap3PayPainelVendas";
import Mosap3PayRelatorios from "@/pages/Mosap3PayRelatorios";
import Mosap3PayNotasCredito from "@/pages/Mosap3PayNotasCredito";
import Mosap3PayFacturas from "@/pages/Mosap3PayFacturas";
import Mosap3PayFacturaDetalhe from "@/pages/Mosap3PayFacturaDetalhe";
import Mosap3PayStock from "@/pages/Mosap3PayStock";
import Mosap3PayAnalisePrecos from "@/pages/Mosap3PayAnalisePrecos";
import Mosap3PayAuditLogs from "@/pages/Mosap3PayAuditLogs";
import Mosap3PayConfiguracoes from "@/pages/Mosap3PayConfiguracoes";
import Mosap3PayReconciliacao from "@/pages/Mosap3PayReconciliacao";
import Mosap3PayCartoesSim from "@/pages/Mosap3PayCartoesSim";
import Mosap3PayOcorrencias from "@/pages/Mosap3PayOcorrencias";
import FornecedorAuth from "@/pages/fornecedor/FornecedorAuth";
import FornecedorLayout from "@/components/fornecedor/FornecedorLayout";
import FornecedorDashboard from "@/pages/fornecedor/FornecedorDashboard";
import FornecedorPOS from "@/pages/fornecedor/FornecedorPOS";
import FornecedorPOSVenda from "@/pages/fornecedor/FornecedorPOSVenda";
import FornecedorVendas from "@/pages/fornecedor/FornecedorVendas";
import FornecedorFacturas from "@/pages/fornecedor/FornecedorFacturas";
import FornecedorCatalogo from "@/pages/fornecedor/FornecedorCatalogo";

import FornecedorPerfil from "@/pages/fornecedor/FornecedorPerfil";
import FornecedorLojas from "@/pages/fornecedor/FornecedorLojas";
import FornecedorVendedores from "@/pages/fornecedor/FornecedorVendedores";
import FornecedorTurnos from "@/pages/fornecedor/FornecedorTurnos";
import FornecedorEscalas from "@/pages/fornecedor/FornecedorEscalas";
import FornecedorRelatorioVendedores from "@/pages/fornecedor/FornecedorRelatorioVendedores";
import FornecedorSeries from "@/pages/fornecedor/FornecedorSeries";
import NotFound from "@/pages/NotFound";
import Diagnostico from "@/pages/Diagnostico";
import Anomalias from "@/pages/Anomalias";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

const DataRefreshBridge = () => {
  const client = useQueryClient();

  useEffect(() => {
    const refresh = () => {
      client.invalidateQueries();
    };

    window.addEventListener("mosap3-data-refresh", refresh);
    return () => window.removeEventListener("mosap3-data-refresh", refresh);
  }, [client]);

  return null;
};

/** Ao mudar de página, usa a sessão da área (backoffice, fornecedor ou vendedor). */
const SessionAreaSync = () => {
  const location = useLocation();
  const { syncSession } = useAuth();
  useEffect(() => {
    syncSession();
  }, [location.pathname, location.search, syncSession]);
  return null;
};

/** Ligações antigas /agricultor/:id (singular) → /agricultores/:id. */
const RedirectAgricultor = () => {
  const { id } = useParams();
  return <Navigate to={`/agricultores/${encodeURIComponent(id ?? "")}`} replace />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
    <DataRefreshBridge />
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <SessionAreaSync />
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/definir-password" element={<DefinirPassword />} />
          <Route path="/verificacao/:token" element={<VerificacaoCartao />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              {/* Acesso livre a todos os perfis */}
              <Route path="/" element={<Dashboard />} />
              <Route path="/perfil" element={<MeuPerfil />} />
              <Route path="/notificacoes" element={<Notificacoes />} />
              <Route path="/agricultores" element={<Agricultores />} />
              <Route path="/agricultores/:id" element={<FarmerProfile />} />
              <Route path="/agricultor/:id" element={<RedirectAgricultor />} />
              <Route path="/cartoes-id" element={<CartoesId />} />
              <Route path="/cartoes-id/lote" element={<CartaoIdLote />} />
              <Route path="/escolas" element={<EscolasCampo />} />
              <Route path="/escolas/auditoria" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="ecas.manage"><EscolasAuditoria /></RoleGuard>} />
              <Route path="/escolas/provincia/:slug" element={<ProvinciaEscolas />} />
              <Route path="/escolas/:id" element={<EscolaDetalhe />} />
              <Route path="/escolas/:id/ficha" element={<FichaEscola />} />
              <Route path="/agricultores/:id/ficha" element={<FichaProdutor />} />
              <Route path="/parcelas" element={<Parcelas />} />
              <Route path="/producao" element={<Producao />} />
              <Route path="/instalar" element={<Instalar />} />
              <Route path="/diagnostico" element={<Diagnostico />} />
              <Route path="/patec" element={<Patec />} />
              <Route path="/mosap3pay" element={<Mosap3Pay />} />
              <Route path="/mosap3pay/fornecedores" element={<Mosap3PayFornecedores />} />
              {/* A aprovação faz-se na página de fornecedores (filtro Pendente). */}
              <Route path="/mosap3pay/fornecedores/aprovacoes" element={<Navigate to="/mosap3pay/fornecedores?status=pendente" replace />} />
              {/* O backoffice só consulta: vende-se no portal do fornecedor. */}
              <Route path="/mosap3pay/pos" element={<Navigate to="/mosap3pay/vendas" replace />} />
              <Route path="/mosap3pay/vendas" element={<Mosap3PayVendas />} />
              <Route path="/mosap3pay/painel-vendas" element={<Mosap3PayPainelVendas />} />
              <Route path="/mosap3pay/relatorios" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="reports.view"><Mosap3PayRelatorios /></RoleGuard>} />
              <Route path="/mosap3pay/facturas" element={<Mosap3PayFacturas />} />
              <Route path="/mosap3pay/facturas/:id" element={<Mosap3PayFacturaDetalhe />} />
              <Route path="/mosap3pay/notas-credito" element={<Mosap3PayNotasCredito />} />
              <Route path="/mosap3pay/stock" element={<Mosap3PayStock />} />
              <Route path="/mosap3pay/analise-precos" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="suppliers.view"><Mosap3PayAnalisePrecos /></RoleGuard>} />
              <Route path="/mosap3pay/auditoria" element={<RoleGuard allowedRoles={["admin"]} permission="audit.view"><Mosap3PayAuditLogs /></RoleGuard>} />
              <Route path="/mosap3pay/configuracoes" element={<Mosap3PayConfiguracoes />} />
              <Route path="/mosap3pay/reconciliacao" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]}><Mosap3PayReconciliacao /></RoleGuard>} />
              <Route path="/mosap3pay/cartoes-sim" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]}><Mosap3PayCartoesSim /></RoleGuard>} />
              <Route path="/mosap3pay/ocorrencias" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]}><Mosap3PayOcorrencias /></RoleGuard>} />

              {/* Incentivos & Transações: admin, gestor_incentivos */}
              <Route path="/incentivos" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="incentives.view"><Incentivos /></RoleGuard>} />
              <Route path="/transacoes" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="transactions.view"><Transacoes /></RoleGuard>} />
              <Route path="/telefones-orfaos" element={<RoleGuard allowedRoles={["admin"]} permission="incentives.view"><TelefonesOrfaos /></RoleGuard>} />
              <Route path="/revisao-provincias" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="incentives.view"><RevisaoProvincias /></RoleGuard>} />
              <Route path="/revisao-inferencias" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]} permission="incentives.view"><RevisaoInferencias /></RoleGuard>} />
              <Route path="/relatorios/snapshots" element={<RoleGuard allowedRoles={["admin"]}><RelatorioSnapshots /></RoleGuard>} />
              <Route path="/anomalias" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos"]}><Anomalias /></RoleGuard>} />


              {/* Relatórios: todos excepto junior_agronegocio e tecnico_extensionista */}
              <Route path="/relatorios" element={<RoleGuard allowedRoles={["admin", "gestor_incentivos", "senior_agricultura", "senior_monitoria", "junior_monitoria", "junior_agricultura", "senior_agronegocio"]} permission="reports.view"><Relatorios /></RoleGuard>} />

              {/* Admin only */}
              <Route path="/utilizadores" element={<RoleGuard allowedRoles={["admin"]} permission="users.view"><Utilizadores /></RoleGuard>} />
              <Route path="/perfis" element={<RoleGuard allowedRoles={["admin"]} permission="roles.view"><Perfis /></RoleGuard>} />
              <Route path="/configuracoes" element={<RoleGuard allowedRoles={["admin"]} permission="settings.view"><Configuracoes /></RoleGuard>} />
              <Route path="/provincias" element={<RoleGuard allowedRoles={["admin"]} permission="provinces.view"><GestaoProvincias /></RoleGuard>} />
            </Route>
          </Route>

          {/* Supplier Portal (isolated) */}
          <Route path="/fornecedor/login" element={<FornecedorAuth />} />
          <Route path="/fornecedor" element={<FornecedorLayout />}>
            <Route index element={<FornecedorDashboard />} />
            <Route path="catalogo" element={<FornecedorCatalogo />} />
            <Route path="produtos" element={<Navigate to="/fornecedor/catalogo" replace />} />
            <Route path="stock" element={<Navigate to="/fornecedor/catalogo" replace />} />
            <Route path="precos" element={<Navigate to="/fornecedor/catalogo" replace />} />
            <Route path="pos" element={<FornecedorPOS />} />
            <Route path="pos/venda" element={<FornecedorPOSVenda />} />
            <Route path="vendas" element={<FornecedorVendas />} />
            <Route path="facturas" element={<FornecedorFacturas />} />
            <Route path="lojas" element={<FornecedorLojas />} />
            <Route path="vendedores" element={<FornecedorVendedores />} />
            <Route path="turnos" element={<FornecedorTurnos />} />
            <Route path="escalas" element={<FornecedorEscalas />} />
            <Route path="relatorios/vendedores" element={<FornecedorRelatorioVendedores />} />
            <Route path="series" element={<FornecedorSeries />} />
            <Route path="perfil" element={<FornecedorPerfil />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
