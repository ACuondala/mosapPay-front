import { Link, useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { navItems, type NavItem } from "./AppNavbar";
import { useAuth } from "@/hooks/useAuth";
import { visibleNavItems } from "@/lib/navAccess";
import { usePatecPendingCount } from "@/hooks/usePatecPendingCount";
import SidebarBrand from "./SidebarBrand";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useCollapsedMenus } from "@/hooks/useCollapsedMenus";

// Group nav items into logical sections
const SECTION_MAP: Record<string, string> = {
  Dashboard: "Visão geral",
  Produtores: "Operação",
  Escolas: "Operação",
  Parcelas: "Operação",
  Produção: "Operação",
  Incentivos: "Incentivos",
  MOSAP3Pay: "Comercial",
  Relatórios: "Comercial",
  Anomalias: "Comercial",
  Utilizadores: "Sistema",
  Configurações: "Sistema",
  Instalar: "Sistema",
};

const SECTION_ORDER = ["Visão geral", "Operação", "Incentivos", "Comercial", "Sistema"];

const AppSidebar = () => {
  const location = useLocation();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { user, roles, isAdmin, hasPermission } = useAuth();
  const { data: patecPending = 0 } = usePatecPendingCount();
  const { isMenuOpen, setMenuOpen } = useCollapsedMenus("sidebar-collapsed-menus");

  const visible = user ? visibleNavItems(navItems, { isAdmin, roles, hasPermission }) : navItems;

  // Group by section
  const grouped: Record<string, NavItem[]> = {};
  visible.forEach((item) => {
    const section = SECTION_MAP[item.label] || "Outros";
    grouped[section] = grouped[section] || [];
    grouped[section].push(item);
  });

  const isActivePath = (path?: string) => path && location.pathname === path;
  const isChildActive = (item: NavItem) => item.children?.some((c) => location.pathname === c.path);

  return (
    <Sidebar
      collapsible="icon"
      className="border-r border-sidebar-border/70 [&_[data-sidebar=sidebar]]:bg-gradient-to-b [&_[data-sidebar=sidebar]]:from-sidebar [&_[data-sidebar=sidebar]]:to-[hsl(152_34%_8%)]"
    >
      <SidebarBrand to="/" title="MOSAP3" subtitle="Projecto Mosap3" active={!!isActivePath("/")} />

      <SidebarContent className="gap-0">
        {SECTION_ORDER.filter((s) => grouped[s]?.length).map((section) => {
          const sectionKey = `section:${section}`;
          // In icon mode the labels are hidden, so always show every item
          const sectionOpen = collapsed || isMenuOpen(sectionKey);
          return (
            <Collapsible
              key={section}
              open={sectionOpen}
              onOpenChange={(open) => setMenuOpen(sectionKey, open)}
              asChild
            >
              <SidebarGroup>
                {!collapsed && (
                  <SidebarGroupLabel
                    asChild
                    className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50"
                  >
                    <CollapsibleTrigger className="w-full cursor-pointer hover:text-sidebar-foreground/80 transition-colors">
                      {section}
                      <ChevronDown
                        className={`ml-auto h-3.5 w-3.5 transition-transform duration-200 ${sectionOpen ? "" : "-rotate-90"}`}
                      />
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                )}
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {grouped[section].map((item) => {
                        if (item.children) {
                          const childActive = isChildActive(item);
                          const menuKey = `menu:${item.label}`;
                          const menuOpen = isMenuOpen(menuKey);
                          return (
                            <Collapsible
                              key={item.label}
                              open={menuOpen}
                              onOpenChange={(open) => setMenuOpen(menuKey, open)}
                              asChild
                            >
                              <SidebarMenuItem>
                                <CollapsibleTrigger asChild>
                                  <SidebarMenuButton
                                    tooltip={item.label}
                                    isActive={childActive}
                                    className="data-[active=true]:bg-sidebar-primary/15 data-[active=true]:text-sidebar-primary data-[active=true]:font-medium"
                                  >
                                    <item.icon className="h-4 w-4" />
                                    <span>{item.label}</span>
                                    <ChevronDown
                                      className={`ml-auto h-4 w-4 transition-transform duration-200 ${menuOpen ? "" : "-rotate-90"}`}
                                    />
                                  </SidebarMenuButton>
                                </CollapsibleTrigger>
                                {!collapsed && (
                                  <CollapsibleContent>
                                    <SidebarMenuSub>
                                      {item.children.map((child) => {
                                        const active = location.pathname === child.path;
                                        return (
                                          <SidebarMenuSubItem key={child.path}>
                                            <SidebarMenuSubButton asChild isActive={active}>
                                              <Link to={child.path} className="flex items-center gap-2">
                                                {child.icon && <child.icon className="h-3.5 w-3.5" />}
                                                <span>{child.label}</span>
                                                {child.label === "PATEC" && patecPending > 0 && (
                                                  <span className="ml-auto inline-flex items-center justify-center h-4 min-w-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold">
                                                    {patecPending}
                                                  </span>
                                                )}
                                              </Link>
                                            </SidebarMenuSubButton>
                                          </SidebarMenuSubItem>
                                        );
                                      })}
                                    </SidebarMenuSub>
                                  </CollapsibleContent>
                                )}
                              </SidebarMenuItem>
                            </Collapsible>
                          );
                        }

                        const active = isActivePath(item.path);
                        return (
                          <SidebarMenuItem key={item.path}>
                            <SidebarMenuButton
                              asChild
                              tooltip={item.label}
                              isActive={!!active}
                              className="data-[active=true]:bg-sidebar-primary/15 data-[active=true]:text-sidebar-primary data-[active=true]:font-medium relative data-[active=true]:before:content-[''] data-[active=true]:before:absolute data-[active=true]:before:left-0 data-[active=true]:before:top-1/2 data-[active=true]:before:-translate-y-1/2 data-[active=true]:before:h-5 data-[active=true]:before:w-0.5 data-[active=true]:before:bg-sidebar-primary data-[active=true]:before:rounded-r"
                            >
                              <Link to={item.path!}>
                                <item.icon className="h-4 w-4" />
                                <span>{item.label}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>

    </Sidebar>
  );
};

export default AppSidebar;
