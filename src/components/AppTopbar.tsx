import { Link, useLocation } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import NotificationBell from "@/components/NotificationBell";
import UserMenu, { type UserMenuProps } from "@/components/UserMenu";
import { Separator } from "@/components/ui/separator";
import { Fragment, useMemo } from "react";

const ROUTE_LABELS: Record<string, string> = {
  "": "Dashboard",
  agricultores: "Produtores",
  escolas: "Escolas de Campo",
  "escolas-campo": "Escolas de Campo",
  "notas-credito": "Notas de Crédito",
  facturas: "Facturas",
  provincia: "Província",
  ficha: "Ficha",
  parcelas: "Parcelas",
  producao: "Produção",
  incentivos: "Incentivos",
  transacoes: "Transações",
  patec: "PATEC",
  mosap3pay: "MOSAP3Pay",
  fornecedores: "Fornecedores",
  pos: "Terminal POS",
  vendas: "Vendas",
  stock: "Stock",
  relatorios: "Relatórios",
  auditoria: "Auditoria",
  configuracoes: "Configurações",
  utilizadores: "Utilizadores",
  perfis: "Perfis",
  perfil: "O meu perfil",
  provincias: "Províncias",
  instalar: "Instalar App",
};

const labelFor = (segment: string, labels: Record<string, string>) => {
  if (labels[segment]) return labels[segment];
  const spaced = segment.replace(/-/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

interface AppTopbarProps {
  /** Raiz da área ("/" no backoffice, "/fornecedor" no portal): é o "Início" do breadcrumb. */
  basePath?: string;
  /** Nomes dos segmentos do URL no breadcrumb. */
  labels?: Record<string, string>;
  showNotifications?: boolean;
  userMenu?: UserMenuProps;
}

/**
 * Barra de topo: abrir/fechar a barra lateral, breadcrumb, notificações e
 * utilizador. A mesma no backoffice e no portal do fornecedor.
 */
const AppTopbar = ({ basePath = "/", labels = ROUTE_LABELS, showNotifications = true, userMenu }: AppTopbarProps) => {
  const location = useLocation();

  const crumbs = useMemo(() => {
    const base = basePath.replace(/\/+$/, "");
    const rest = location.pathname.startsWith(base) ? location.pathname.slice(base.length) : location.pathname;
    const segments = rest.split("/").filter(Boolean);
    const home = base || "/";
    if (segments.length === 0) return [{ label: "Dashboard", path: home, isLast: true }];
    return [
      { label: "Início", path: home, isLast: false },
      ...segments.map((seg, i) => ({
        label: labelFor(seg, labels),
        path: base + "/" + segments.slice(0, i + 1).join("/"),
        isLast: i === segments.length - 1,
      })),
    ];
  }, [location.pathname, basePath, labels]);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-background/70 px-3 backdrop-blur-xl md:px-4 supports-[backdrop-filter]:bg-background/55">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent" />
      <SidebarTrigger className="text-foreground" />
      <Separator orientation="vertical" className="h-5" />

      <Breadcrumb className="flex-1 min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, i) => (
            <Fragment key={crumb.path}>
              <BreadcrumbItem className="hidden md:inline-flex">
                {crumb.isLast ? (
                  <BreadcrumbPage className="text-sm font-medium truncate max-w-[200px]">
                    {crumb.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link to={crumb.path} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
                      {crumb.label}
                    </Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {i < crumbs.length - 1 && (
                <BreadcrumbSeparator className="hidden md:inline-flex text-muted-foreground/50" />
              )}
            </Fragment>
          ))}
          {/* Mobile: only last crumb */}
          <BreadcrumbItem className="md:hidden">
            <BreadcrumbPage className="text-sm font-medium truncate">
              {crumbs[crumbs.length - 1].label}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex items-center gap-1.5 ml-auto">
        {showNotifications && (
          <>
            <NotificationBell />
            <Separator orientation="vertical" className="mx-1 h-6" />
          </>
        )}
        <UserMenu {...userMenu} />
      </div>
    </header>
  );
};

export default AppTopbar;
