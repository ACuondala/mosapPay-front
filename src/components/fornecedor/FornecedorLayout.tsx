import { useEffect, useState } from "react";
import { Outlet, Navigate, useNavigate, Link, useLocation } from "react-router-dom";
import { api } from "@/integrations/api/client";
import { useAuth } from "@/hooks/useAuth";
import { LayoutDashboard, Package, Monitor, ShoppingCart, LogOut, Menu, X, Settings, Store, Receipt, UserCog, Clock, BarChart3, FileText, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { toast } from "sonner";

interface Supplier {
  id: string;
  name: string;
  status: string;
  user_id: string;
}

// Este menu é só para o dono da conta — um vendedor nunca o vê (fica
// preso ao kiosk de venda, ver a verificação isSeller mais abaixo).
const navItems = [
  { to: "/fornecedor", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/fornecedor/catalogo", icon: Package, label: "Catálogo & Stock" },
  //{ to: "/fornecedor/pos/venda", icon: ShoppingCart, label: "Vender (Terminal POS)" },
  { to: "/fornecedor/pos", icon: Monitor, label: "Terminais POS" },
  { to: "/fornecedor/vendedores", icon: UserCog, label: "Vendedores" },
  { to: "/fornecedor/escalas", icon: CalendarDays, label: "Escalas" },
  { to: "/fornecedor/turnos", icon: Clock, label: "Turnos" },
  { to: "/fornecedor/vendas", icon: ShoppingCart, label: "Vendas" },
  { to: "/fornecedor/relatorios/vendedores", icon: BarChart3, label: "Relatório Vendedores" },
  { to: "/fornecedor/facturas", icon: Receipt, label: "Facturas" },
  { to: "/fornecedor/series", icon: FileText, label: "Séries" },
  { to: "/fornecedor/lojas", icon: Store, label: "Lojas" },
  { to: "/fornecedor/perfil", icon: Settings, label: "Perfil da Empresa" },
];

const FornecedorLayout = () => {
  const { user, authReady, clearSession } = useAuth();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [isSeller, setIsSeller] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const logout = () => clearSession("/auth?profile=fornecedor");

  useEffect(() => {
    if (!authReady) return;

    const check = async () => {
      if (!user) { navigate("/auth?profile=fornecedor"); return; }
      try {
        const res = await api.get<{ data: Supplier[] }>("/supplier", { user_id: user.id, per_page: 1 });
        const owned = res.data?.[0];
        if (owned) {
          setSupplier(owned);
          setIsSeller(false);
          return;
        }

        // Não é dono — pode ser um vendedor (conta ligada via supplier_sellers).
        const sellerRes = await api.get<{ data: Array<{ supplier_id: string }> }>(
          "/supplier-seller", { user_id: user.id, per_page: 1 },
        );
        const sellerRow = sellerRes.data?.[0];
        if (!sellerRow) {
          toast.error("Conta não associada a fornecedor");
          logout();
          return;
        }
        const supplierRes = await api.get<{ data: Supplier[] }>("/supplier", { id: sellerRow.supplier_id, per_page: 1 });
        const sellerSupplier = supplierRes.data?.[0];
        if (!sellerSupplier) {
          toast.error("Conta não associada a fornecedor");
          logout();
          return;
        }
        setSupplier(sellerSupplier);
        setIsSeller(true);
      } finally {
        setLoading(false);
      }
    };
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user, navigate]);

  const handleLogout = () => { logout(); };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" /></div>;

  if (supplier?.status === "Pendente") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-md">
          <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.supplierPending} />
          <h1 className="text-xl font-bold font-heading">Aguarde pela validação</h1>
          <p className="text-muted-foreground">A sua conta de fornecedor está a aguardar aprovação pelo administrador do MOSAP3. Será notificado por email quando a conta for activada.</p>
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
        <Outlet context={{ supplier, isSeller }} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-sidebar text-sidebar-foreground transform transition-transform lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-3 p-4 border-b border-sidebar-border">
          <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.supplierSidebar} />
          <div>
            <p className="font-heading font-bold text-sm text-sidebar-primary">MOSAP3Pay</p>
            <p className="text-[10px] text-sidebar-foreground/60 truncate">{supplier?.name}</p>
          </div>
          <button className="lg:hidden ml-auto" onClick={() => setMobileOpen(false)}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="p-3 space-y-1">
          {(() => {
            // Compute a single active item using longest-prefix matching so
            // overlapping routes (e.g. /fornecedor/pos vs /fornecedor/pos/venda)
            // never light up at the same time.
            let path = location.pathname;
            // Legacy redirects: /fornecedor/stock and /fornecedor/precos render
            // /fornecedor/catalogo?tab=stock — treat them as the catalogo route.
            if (path === "/fornecedor/stock" || path === "/fornecedor/precos") {
              path = "/fornecedor/catalogo";
            }

            let activeTo: string | null = null;
            if (path === "/fornecedor") {
              activeTo = "/fornecedor";
            } else {
              let bestLen = -1;
              for (const item of navItems) {
                if (item.to === "/fornecedor") continue; // dashboard: exact only
                const matches = path === item.to || path.startsWith(item.to + "/");
                if (matches && item.to.length > bestLen) {
                  bestLen = item.to.length;
                  activeTo = item.to;
                }
              }
            }

            return navItems.map((item) => {
              const active = item.to === activeTo;
              return (
                <Link key={item.to} to={item.to} onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${active ? "bg-sidebar-accent text-sidebar-primary" : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50"}`}>
                  <item.icon className="h-4 w-4" />
                  <span className="flex-1">{item.label}</span>
                  {(item as any).badge && <span className="text-[10px] bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full font-semibold">{(item as any).badge}</span>}
                </Link>
              );
            });
          })()}
        </nav>

        <div className="absolute bottom-4 left-3 right-3">
          <Button variant="ghost" className="w-full justify-start text-sidebar-foreground/60 hover:text-sidebar-foreground" onClick={handleLogout}>
            <LogOut className="h-4 w-4 mr-2" /> Terminar sessão
          </Button>
        </div>
      </aside>

      {/* Overlay */}
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />}

      {/* Main */}
      <main className="flex-1 lg:ml-64">
        <header className="sticky top-0 z-20 bg-card border-b border-border px-4 py-3 flex items-center gap-3 lg:hidden">
          <button onClick={() => setMobileOpen(true)}><Menu className="h-5 w-5" /></button>
          <span className="font-heading font-bold text-sm">MOSAP3Pay</span>
        </header>
        <div className="p-4 lg:p-6">
          <Outlet context={{ supplier, isSeller }} />
        </div>
      </main>
    </div>
  );
};

export default FornecedorLayout;
