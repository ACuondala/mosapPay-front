import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import SidebarBrand from "@/components/SidebarBrand";
import { useCollapsedMenus } from "@/hooks/useCollapsedMenus";
import { PORTAL_SECTIONS, activePortalItem } from "./portalNav";

/** Barra lateral do portal do fornecedor, igual à do backoffice (AppSidebar). */
export default function PortalSidebar({ supplierName }: { supplierName?: string | null }) {
  const { pathname } = useLocation();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { isMenuOpen, setMenuOpen } = useCollapsedMenus("portal-sidebar-collapsed-menus");
  const active = useMemo(() => activePortalItem(pathname), [pathname]);

  return (
    <Sidebar
      collapsible="icon"
      className="border-r border-sidebar-border/70 [&_[data-sidebar=sidebar]]:bg-gradient-to-b [&_[data-sidebar=sidebar]]:from-sidebar [&_[data-sidebar=sidebar]]:to-[hsl(152_34%_8%)]"
    >
      <SidebarBrand to="/fornecedor" title="MOSAP3Pay" subtitle={supplierName ?? "Portal do Fornecedor"} active={active === "/fornecedor"} />

      <SidebarContent className="gap-0">
        {PORTAL_SECTIONS.map((section) => {
          const key = `section:${section.title}`;
          const open = collapsed || isMenuOpen(key);
          return (
            <Collapsible key={section.title} open={open} onOpenChange={(o) => setMenuOpen(key, o)} asChild>
              <SidebarGroup>
                {!collapsed && (
                  <SidebarGroupLabel asChild className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50">
                    <CollapsibleTrigger className="w-full cursor-pointer hover:text-sidebar-foreground/80 transition-colors">
                      {section.title}
                      <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                )}
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {section.items.map((item) => (
                        <SidebarMenuItem key={item.to}>
                          <SidebarMenuButton
                            asChild
                            tooltip={item.label}
                            isActive={item.to === active}
                            className="data-[active=true]:bg-sidebar-primary/15 data-[active=true]:text-sidebar-primary data-[active=true]:font-medium relative data-[active=true]:before:content-[''] data-[active=true]:before:absolute data-[active=true]:before:left-0 data-[active=true]:before:top-1/2 data-[active=true]:before:-translate-y-1/2 data-[active=true]:before:h-5 data-[active=true]:before:w-0.5 data-[active=true]:before:bg-sidebar-primary data-[active=true]:before:rounded-r"
                          >
                            <Link to={item.to}>
                              <item.icon className="h-4 w-4" />
                              <span>{item.label}</span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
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
}
