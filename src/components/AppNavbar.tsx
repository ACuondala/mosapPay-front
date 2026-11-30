import { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  
  ArrowLeftRight,
  UserCog,
  Settings,
  ChevronDown,
  UserPlus,
  School,
  Wheat,
  Gift,
  ShoppingCart,
  MapPin,
  Smartphone,
  Bell,
  Search,
  User,
  LogOut,
  Menu,
  X,
  FileText,
  BarChart3,
  Package,
  Shield,
  CreditCard,
  IdCard,
  Store,
  Monitor,
  Receipt,
  PhoneOff,
  Wand2,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { useAuth } from "@/hooks/useAuth";
import { visibleNavItems } from "@/lib/navAccess";
import { usePatecPendingCount } from "@/hooks/usePatecPendingCount";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import NotificationBell from "@/components/NotificationBell";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

type NavItem = {
  icon: any;
  label: string;
  path?: string;
  children?: { label: string; path: string; icon?: any; allowedRoles?: AppRole[]; permission?: string; badge?: string; separatorBefore?: boolean }[];
  allowedRoles?: AppRole[];
  sidebar?: boolean;
  /** Permissão RBAC necessária (ex.: "users.view"); sem ela, vale allowedRoles. */
  permission?: string;
};

export type { NavItem, AppRole };

const ALL_ROLES: AppRole[] = [
  "admin", "gestor_incentivos",
  "senior_agricultura", "senior_monitoria", "senior_agronegocio",
  "junior_agricultura", "junior_monitoria", "junior_agronegocio",
  "tecnico_extensionista",
];

export const navItems: NavItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/", sidebar: true, permission: "dashboard.view" },
  {
    icon: Users,
    label: "Produtores",
    sidebar: true,
    permission: "farmers.view",
    children: [
      { label: "Registo do Pequeno Produtor", path: "/agricultores", icon: UserPlus },
      { label: "Cartões ID", path: "/cartoes-id", icon: IdCard },
    ],
  },
  { icon: School, label: "Escolas", path: "/escolas", permission: "schools.view" },
  {
    icon: Gift,
    label: "Incentivos",
    sidebar: true,
    allowedRoles: ["admin", "gestor_incentivos"],
    permission: "incentives.view",
    children: [
      { label: "PATEC", path: "/patec", icon: Package },
      { label: "Incentivos", path: "/incentivos", icon: Gift },
      { label: "Transações", path: "/transacoes", icon: ArrowLeftRight },
      { label: "Telefones Órfãos", path: "/telefones-orfaos", icon: PhoneOff },
      { label: "Revisão por Província", path: "/revisao-provincias", icon: Wand2 },
      { label: "Revisão de Inferências", path: "/revisao-inferencias", icon: Sparkles },
      { label: "Soma vs. Snapshot", path: "/relatorios/snapshots", icon: BarChart3 },
    ],
  },
  { icon: MapPin, label: "Parcelas", path: "/parcelas", permission: "parcels.view", allowedRoles: ["admin","gestor_incentivos","senior_agricultura","junior_agricultura","tecnico_extensionista"] },
  { icon: Wheat, label: "Produção", path: "/producao", permission: "production.view", allowedRoles: ["admin","gestor_incentivos","senior_agricultura","junior_agricultura","tecnico_extensionista"] },
  {
    icon: CreditCard,
    label: "MOSAP3Pay",
    sidebar: true,
    allowedRoles: ["admin", "gestor_incentivos"],
    permission: "payments.view",
    children: [
      { label: "Dashboard", path: "/mosap3pay", icon: CreditCard },
      { label: "Fornecedores", path: "/mosap3pay/fornecedores", icon: Store, separatorBefore: true },
      { label: "Aprovação de Fornecedores", path: "/mosap3pay/fornecedores/aprovacoes", icon: ShieldCheck, allowedRoles: ["admin"] },
      { label: "Stock", path: "/mosap3pay/stock", icon: Package },
      //{ label: "Terminal POS", path: "/mosap3pay/pos", icon: Monitor, separatorBefore: true },
      { label: "Vendas", path: "/mosap3pay/vendas", icon: ShoppingCart },
      { label: "Painel de Vendas", path: "/mosap3pay/painel-vendas", icon: BarChart3, badge: "Novo" },
      { label: "Facturas", path: "/mosap3pay/facturas", icon: Receipt },
      { label: "Notas de Crédito", path: "/mosap3pay/notas-credito", icon: FileText, badge: "Novo" },
      { label: "Análise de Preços", path: "/mosap3pay/analise-precos", icon: TrendingUp, badge: "Novo", separatorBefore: true },
      { label: "Relatórios", path: "/mosap3pay/relatorios", icon: BarChart3 },
      { label: "Reconciliação", path: "/mosap3pay/reconciliacao", icon: Wand2 },
      { label: "Cartões SIM", path: "/mosap3pay/cartoes-sim", icon: Smartphone, separatorBefore: true },
      { label: "Ocorrências", path: "/mosap3pay/ocorrencias", icon: AlertTriangle },
      { label: "Auditoria", path: "/mosap3pay/auditoria", icon: Shield },
      { label: "Configurações", path: "/mosap3pay/configuracoes", icon: Settings },
    ],
  },
  {
    icon: FileText,
    label: "Relatórios",
    path: "/relatorios",
    allowedRoles: ["admin", "gestor_incentivos", "senior_agricultura", "senior_monitoria", "junior_monitoria", "junior_agricultura", "senior_agronegocio"],
    permission: "reports.view",
  },
  {
    icon: Shield,
    label: "Anomalias",
    path: "/anomalias",
    sidebar: true,
    allowedRoles: ["admin", "gestor_incentivos"],
  },
  {
    icon: UserCog,
    label: "Utilizadores",
    sidebar: true,
    // Visível se o utilizador puder ver algum dos submenus.
    children: [
      { label: "Lista de Utilizadores", path: "/utilizadores", permission: "users.view" },
      { label: "Perfis", path: "/perfis", permission: "roles.view" },
    ],
  },
  {
    icon: Settings,
    label: "Configurações",
    sidebar: true,
    allowedRoles: ["admin"],
    permission: "settings.view",
    children: [
      { label: "Geral", path: "/configuracoes", icon: Settings },
      { label: "Províncias", path: "/provincias", icon: MapPin },
    ],
  },
  { icon: Smartphone, label: "Instalar", path: "/instalar" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  gestor_incentivos: "Gestor de Incentivos",
  senior_agricultura: "Sénior Agricultura",
  senior_monitoria: "Sénior Monitoria",
  junior_monitoria: "Júnior Monitoria",
  junior_agricultura: "Júnior Agricultura",
  senior_agronegocio: "Sénior Agronegócio",
  junior_agronegocio: "Júnior Agronegócio",
  tecnico_extensionista: "Técnico Extensionista",
};

const AppNavbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { user, profile, roles, isAdmin, hasPermission, clearSession } = useAuth();
  const { data: patecPending = 0 } = usePatecPendingCount();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const dropdownTimeout = useRef<NodeJS.Timeout | null>(null);

  const displayName = profile?.full_name || user?.email || "Utilizador";
  const primaryRole = roles.length > 0 ? ROLE_LABELS[roles[0]] || roles[0] : "Sem perfil";

  const mobileVisibleItems = user ? visibleNavItems(navItems, { isAdmin, roles, hasPermission }) : navItems;
  const visibleItems = mobileVisibleItems.filter((item) => !item.sidebar);

  const handleLogout = () => {
    clearSession();
  };

  const isActive = (path?: string) => path && location.pathname === path;
  const isChildActive = (item: NavItem) => item.children?.some((c) => location.pathname === c.path);

  const handleDropdownEnter = (label: string) => {
    if (dropdownTimeout.current) clearTimeout(dropdownTimeout.current);
    setOpenDropdown(label);
  };

  const handleDropdownLeave = () => {
    dropdownTimeout.current = setTimeout(() => setOpenDropdown(null), 150);
  };

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
    setOpenDropdown(null);
  }, [location.pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-border" style={{ background: "hsl(var(--sidebar-background))" }}>
      {/* Top bar: logo + user */}
      <div className="flex items-center justify-between h-14 px-3 md:px-6">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2 flex-shrink-0">
          <div className="h-9 w-auto bg-card rounded-lg p-0.5">
            <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.navbar} />
          </div>
          <span className="font-heading font-bold text-base" style={{ color: "hsl(var(--sidebar-primary))" }}>
            MOSAP3
          </span>
        </Link>

        {/* Desktop nav */}
        {!isMobile && (
          <nav className="flex items-center gap-0.5 flex-1 justify-center mx-4 overflow-x-auto">
            {visibleItems.map((item) => {
              if (item.children) {
                const active = isChildActive(item);
                return (
                  <div
                    key={item.label}
                    className="relative"
                    onMouseEnter={() => handleDropdownEnter(item.label)}
                    onMouseLeave={handleDropdownLeave}
                  >
                    <button
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                        active
                          ? "bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-primary))]"
                          : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]"
                      }`}
                    >
                      <item.icon className="h-4 w-4" />
                      <span>{item.label}</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    {openDropdown === item.label && (
                      <div
                        className="absolute top-full left-0 mt-1 min-w-[200px] rounded-lg border border-border bg-card shadow-lg py-1 z-50"
                        onMouseEnter={() => handleDropdownEnter(item.label)}
                        onMouseLeave={handleDropdownLeave}
                      >
                        {item.children.map((child) => (
                          <Link
                            key={child.path}
                            to={child.path}
                            className={`flex items-center gap-2 px-4 py-2.5 text-sm transition-colors ${
                              child.separatorBefore ? "border-t border-border mt-1 pt-2.5" : ""
                            } ${
                              location.pathname === child.path
                                ? "bg-accent text-accent-foreground font-medium"
                                : "text-foreground hover:bg-muted"
                            }`}
                          >
                            {child.icon && <child.icon className="h-4 w-4" />}
                            <span className="flex-1">{child.label}</span>
                            {child.badge && (
                              <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/15 text-primary">
                                {child.badge}
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <Link
                  key={item.path}
                  to={item.path!}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive(item.path)
                      ? "bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-primary))]"
                      : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]"
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.label === "PATEC" && patecPending > 0 && (
                    <span className="ml-1 inline-flex items-center justify-center h-5 min-w-[20px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold">
                      {patecPending}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}

        {/* Right side: user info */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <NotificationBell />
          <div className="hidden sm:flex items-center gap-2 pl-2 border-l" style={{ borderColor: "hsl(var(--sidebar-border))" }}>
            <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center">
              <User className="h-3.5 w-3.5 text-primary-foreground" />
            </div>
            <div className="text-xs">
              <p className="font-semibold leading-none truncate max-w-[100px]" style={{ color: "hsl(var(--sidebar-foreground))" }}>{displayName}</p>
              <p className="text-[10px]" style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}>{primaryRole}</p>
            </div>
          </div>
          {user && (
            <Button variant="ghost" size="icon" onClick={handleLogout} title="Terminar sessão">
              <LogOut className="h-4 w-4" style={{ color: "hsl(var(--sidebar-foreground))" }} />
            </Button>
          )}
          {isMobile && (
            <Button variant="ghost" size="icon" onClick={() => setMobileOpen(!mobileOpen)}>
              {mobileOpen ? (
                <X className="h-5 w-5" style={{ color: "hsl(var(--sidebar-foreground))" }} />
              ) : (
                <Menu className="h-5 w-5" style={{ color: "hsl(var(--sidebar-foreground))" }} />
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Mobile nav dropdown */}
      {isMobile && mobileOpen && (
        <nav className="border-t px-3 py-2 max-h-[70vh] overflow-y-auto" style={{ borderColor: "hsl(var(--sidebar-border))" }}>
          {mobileVisibleItems.map((item) => {
            if (item.children) {
              const open = openDropdown === item.label;
              const active = isChildActive(item);
              return (
                <div key={item.label}>
                  <button
                    onClick={() => setOpenDropdown(open ? null : item.label)}
                    className={`flex items-center justify-between w-full px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? "bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-primary))]"
                        : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <item.icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </div>
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open && (
                    <div className="ml-6 border-l pl-3 my-1 space-y-0.5" style={{ borderColor: "hsl(var(--sidebar-border))" }}>
                      {item.children.map((child) => (
                        <Link
                          key={child.path}
                          to={child.path}
                          className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm ${
                            location.pathname === child.path
                              ? "text-[hsl(var(--sidebar-primary))] font-medium"
                              : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))]"
                          }`}
                        >
                          {child.icon && <child.icon className="h-4 w-4" />}
                          <span>{child.label}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.path}
                to={item.path!}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  isActive(item.path)
                    ? "bg-[hsl(var(--sidebar-accent))] text-[hsl(var(--sidebar-primary))]"
                    : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))]"
                }`}
              >
                <item.icon className="h-4 w-4" />
                <span>{item.label}</span>
                {item.label === "PATEC" && patecPending > 0 && (
                  <span className="ml-auto inline-flex items-center justify-center h-5 min-w-[20px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold">
                    {patecPending}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
};

export default AppNavbar;
