import { Link } from "react-router-dom";
import { SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";

/**
 * Cabeçalho da barra lateral (logótipo, título e subtítulo), igual no
 * backoffice e no portal do fornecedor. Sem texto quando a barra está em ícones.
 */
export default function SidebarBrand({ to, title, subtitle, active }: {
  to: string;
  title: string;
  subtitle?: string | null;
  active?: boolean;
}) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  return (
    <SidebarHeader className="h-14 shrink-0 justify-center border-b border-sidebar-border/70 py-0">
      <Link
        to={to}
        className="flex items-center gap-2.5 px-2 py-1 rounded-xl transition-colors duration-200 hover:bg-sidebar-accent/60 group/logo"
      >
        <div
          className={`${LOGO_SIZES.sidebar.container} flex-shrink-0 rounded-xl bg-white/95 ring-1 ring-white/10 flex items-center justify-center overflow-hidden shadow-glow-green transition-all duration-200 group-hover/logo:scale-105 ${active ? "ring-2 ring-sidebar-primary/50" : ""}`}
        >
          <img
            src={mosapLogo}
            alt="MOSAP3"
            className={`${LOGO_SIZES.sidebar.image} object-contain transition-transform duration-200 group-hover/logo:scale-[1.08]`}
          />
        </div>
        {!collapsed && (
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="font-heading font-bold text-base text-sidebar-primary">{title}</span>
            {subtitle && <span className="truncate text-[10px] text-sidebar-foreground/60">{subtitle}</span>}
          </div>
        )}
      </Link>
    </SidebarHeader>
  );
}
