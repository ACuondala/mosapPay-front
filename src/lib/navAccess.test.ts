import { describe, expect, it } from "vitest";
import { canAccess, visibleNavItems, type NavAccess } from "./navAccess";
import type { NavItem } from "@/components/AppNavbar";

const Icon = () => null;

const access = (permissions: string[], roles = ["tecnico_extensionista"], isAdmin = false): NavAccess => ({
  isAdmin,
  roles,
  hasPermission: (p) => permissions.includes(p),
});

describe("canAccess", () => {
  it("a permissão decide, mesmo que allowedRoles diga o contrário", () => {
    expect(canAccess({ permission: "users.view", allowedRoles: ["tecnico_extensionista"] }, access([]))).toBe(false);
    expect(canAccess({ permission: "users.view", allowedRoles: ["admin"] }, access(["users.view"]))).toBe(true);
  });

  it("sem permissão definida usa allowedRoles; sem nenhum é livre", () => {
    expect(canAccess({ allowedRoles: ["admin"] }, access([]))).toBe(false);
    expect(canAccess({ allowedRoles: ["tecnico_extensionista"] }, access([]))).toBe(true);
    expect(canAccess({}, access([]))).toBe(true);
  });

  it("o super-admin vê tudo", () => {
    expect(canAccess({ permission: "roles.delete" }, access([], ["admin"], true))).toBe(true);
  });
});

describe("visibleNavItems", () => {
  const items: NavItem[] = [
    { icon: Icon, label: "Dashboard", path: "/", permission: "dashboard.view" },
    {
      icon: Icon,
      label: "Utilizadores",
      children: [
        { label: "Lista", path: "/utilizadores", permission: "users.view" },
        { label: "Perfis", path: "/perfis", permission: "roles.view" },
      ],
    },
  ];

  it("filtra os submenus e mostra o grupo se algum ficar visível", () => {
    const visible = visibleNavItems(items, access(["roles.view"]));
    expect(visible.map((i) => i.label)).toEqual(["Utilizadores"]);
    expect(visible[0].children?.map((c) => c.label)).toEqual(["Perfis"]);
  });

  it("esconde o grupo sem submenus visíveis", () => {
    expect(visibleNavItems(items, access(["dashboard.view"])).map((i) => i.label)).toEqual(["Dashboard"]);
  });
});
