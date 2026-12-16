import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SidebarProvider } from "@/components/ui/sidebar";
import AppTopbar from "@/components/AppTopbar";
import { PORTAL_ROUTE_LABELS, activePortalItem } from "./portalNav";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1", email: "fornecedor@mosap3.test" }, authUser: null, profile: { full_name: "Agro Demo" }, clearSession: vi.fn() }),
}));

describe("menu do portal", () => {
  it("acende um só item, pelo prefixo mais longo", () => {
    expect(activePortalItem("/fornecedor")).toBe("/fornecedor");
    expect(activePortalItem("/fornecedor/pos")).toBe("/fornecedor/pos");
    expect(activePortalItem("/fornecedor/pos/venda")).toBe("/fornecedor/pos");
    expect(activePortalItem("/fornecedor/relatorios/vendedores")).toBe("/fornecedor/relatorios/vendedores");
    expect(activePortalItem("/fornecedor/stock")).toBe("/fornecedor/catalogo");
    expect(activePortalItem("/fornecedor/desconhecida")).toBeNull();
  });
});

describe("AppTopbar no portal", () => {
  it("o breadcrumb começa no portal e usa os nomes do portal", () => {
    render(
      <MemoryRouter initialEntries={["/fornecedor/catalogo"]}>
        <SidebarProvider>
          <AppTopbar basePath="/fornecedor" labels={PORTAL_ROUTE_LABELS} showNotifications={false} />
        </SidebarProvider>
      </MemoryRouter>,
    );

    const home = screen.getByRole("link", { name: "Início" });
    expect(home.getAttribute("href")).toBe("/fornecedor");
    expect(screen.getAllByText("Catálogo & Stock").length).toBeGreaterThan(0);
    expect(screen.queryByText("Fornecedor")).toBeNull();
    expect(screen.queryByLabelText(/notificações/i)).toBeNull();
  });
});
