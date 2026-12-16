import {
  BarChart3, CalendarDays, Clock, FileText, LayoutDashboard, Monitor, Package, Receipt, Settings, ShoppingCart, Store, UserCog,
  type LucideIcon,
} from "lucide-react";

export interface PortalNavItem {
  to: string;
  icon: LucideIcon;
  label: string;
}

/** Menu do dono da conta (o vendedor só vê o kiosk de venda), por secções. */
export const PORTAL_SECTIONS: { title: string; items: PortalNavItem[] }[] = [
  { title: "Visão geral", items: [{ to: "/fornecedor", icon: LayoutDashboard, label: "Dashboard" }] },
  {
    title: "Operação",
    items: [
      { to: "/fornecedor/catalogo", icon: Package, label: "Catálogo & Stock" },
      { to: "/fornecedor/lojas", icon: Store, label: "Lojas" },
      { to: "/fornecedor/pos", icon: Monitor, label: "Terminais POS" },
      { to: "/fornecedor/vendedores", icon: UserCog, label: "Vendedores" },
      { to: "/fornecedor/escalas", icon: CalendarDays, label: "Escalas" },
      { to: "/fornecedor/turnos", icon: Clock, label: "Turnos" },
    ],
  },
  {
    title: "Comercial",
    items: [
      { to: "/fornecedor/vendas", icon: ShoppingCart, label: "Vendas" },
      { to: "/fornecedor/facturas", icon: Receipt, label: "Facturas" },
      { to: "/fornecedor/series", icon: FileText, label: "Séries" },
      { to: "/fornecedor/relatorios/vendedores", icon: BarChart3, label: "Relatório Vendedores" },
    ],
  },
  { title: "Empresa", items: [{ to: "/fornecedor/perfil", icon: Settings, label: "Perfil da Empresa" }] },
];

/** Nomes dos segmentos do URL do portal, para o breadcrumb. */
export const PORTAL_ROUTE_LABELS: Record<string, string> = {
  catalogo: "Catálogo & Stock",
  stock: "Stock",
  precos: "Preços",
  produtos: "Produtos",
  lojas: "Lojas",
  pos: "Terminais POS",
  venda: "Venda",
  vendedores: "Vendedores",
  escalas: "Escalas",
  turnos: "Turnos",
  vendas: "Vendas",
  facturas: "Facturas",
  series: "Séries",
  relatorios: "Relatórios",
  perfil: "Perfil da Empresa",
};

/**
 * Item ativo pelo prefixo mais longo: /fornecedor/pos não acende em
 * /fornecedor/pos/venda se houver um item mais específico, e o Dashboard
 * só no caminho exato. /stock e /precos mostram o catálogo.
 */
export function activePortalItem(pathname: string): string | null {
  const path = pathname === "/fornecedor/stock" || pathname === "/fornecedor/precos" ? "/fornecedor/catalogo" : pathname;
  if (path === "/fornecedor") return "/fornecedor";

  let active: string | null = null;
  for (const item of PORTAL_SECTIONS.flatMap((s) => s.items)) {
    if (item.to === "/fornecedor") continue;
    if ((path === item.to || path.startsWith(item.to + "/")) && item.to.length > (active?.length ?? -1)) {
      active = item.to;
    }
  }
  return active;
}

