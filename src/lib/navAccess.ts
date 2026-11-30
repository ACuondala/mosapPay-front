import type { NavItem } from "@/components/AppNavbar";

/** O que é preciso da sessão para decidir o que o utilizador vê. */
export interface NavAccess {
  isAdmin: boolean;
  roles: string[];
  hasPermission: (permission: string) => boolean;
}

interface AccessRule {
  permission?: string;
  allowedRoles?: string[];
}

/**
 * RBAC: a permissão decide; sem permissão definida, vale a lista antiga de
 * perfis (allowedRoles); sem nenhuma das duas, o item é livre.
 */
export const canAccess = (rule: AccessRule, access: NavAccess): boolean => {
  if (access.isAdmin) return true;
  if (rule.permission) return access.hasPermission(rule.permission);
  if (!rule.allowedRoles || rule.allowedRoles.length === 0) return true;
  return rule.allowedRoles.some((r) => access.roles.includes(r));
};

/**
 * Itens do menu que o utilizador pode ver, com os submenus já filtrados. Um
 * grupo sem nenhum submenu visível desaparece.
 */
export const visibleNavItems = (items: NavItem[], access: NavAccess): NavItem[] =>
  items.flatMap((item) => {
    if (!canAccess(item, access)) return [];
    if (!item.children) return [item];

    const children = item.children.filter((child) => canAccess(child, access));
    return children.length > 0 ? [{ ...item, children }] : [];
  });
