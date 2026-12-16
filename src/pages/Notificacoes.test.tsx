import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Notificacoes from "./Notificacoes";
import { notificationsApi, type NotificationConfig, type NotificationList } from "@/integrations/api/notifications";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" }, authReady: true }) }));
vi.mock("@/integrations/api/notifications", async (original) => {
  const actual = await original<typeof import("@/integrations/api/notifications")>();
  return {
    ...actual,
    notificationsApi: { config: vi.fn(), list: vi.fn(), markAsRead: vi.fn(), markAllAsRead: vi.fn(), remove: vi.fn(), unreadCount: vi.fn() },
  };
});

const api = vi.mocked(notificationsApi);

const config: NotificationConfig = {
  categories: [
    { key: "fornecedores", label: "Fornecedores", description: "Fornecedores por aprovar.", icon: "store", tone: "orange", unread: 1 },
    { key: "sistema", label: "Sistema", description: "Avisos.", icon: "bell", tone: "neutral", unread: 0 },
  ],
  types: [{ key: "supplier.created", category: "fornecedores", label: "Novo fornecedor por aprovar" }],
  unread_total: 1,
  poll_interval_seconds: 60,
  per_page: 20,
  max_per_page: 100,
  bell_limit: 10,
};

const list: NotificationList = {
  data: [
    {
      id: "n1",
      category: "fornecedores",
      type: "supplier.created",
      title: "Novo fornecedor por aprovar",
      body: "Agro Huambo registou-se no portal do fornecedor.",
      entity_type: "supplier",
      entity_id: "s1",
      link: "/mosap3pay/fornecedores?fornecedor=s1",
      details: null,
      read: false,
      read_at: null,
      created_at: new Date().toISOString(),
    },
  ],
  meta: { current_page: 1, last_page: 1, per_page: 20, total: 1, from: 1, to: 1, unread: { total: 1, by_category: { fornecedores: 1, sistema: 0 } } },
};

const categoryNav = () => within(screen.getByRole("navigation", { name: "Categorias" }));

function renderPage(path = "/notificacoes") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/notificacoes" element={<Notificacoes />} />
          <Route path="/mosap3pay/fornecedores" element={<p>Página de fornecedores</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Notificacoes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.config.mockResolvedValue(config);
    api.list.mockResolvedValue(list);
    api.markAsRead.mockResolvedValue({ ...list.data[0], read: true });
    api.markAllAsRead.mockResolvedValue({ updated: 1 });
  });

  it("mostra as categorias do back com as não lidas e a notificação", async () => {
    renderPage();

    expect(await screen.findByText("Novo fornecedor por aprovar")).toBeTruthy();
    expect(categoryNav().getByRole("button", { name: /Fornecedores/ }).textContent).toContain("1");
    expect(categoryNav().getByRole("button", { name: /Sistema/ })).toBeTruthy();
    expect(screen.getByText("1 notificação por ler")).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith({ category: null, unread: false, page: 1, per_page: 20 });
  });

  it("filtra pela categoria e por não lidas", async () => {
    renderPage();
    await screen.findByText("Novo fornecedor por aprovar");

    fireEvent.click(categoryNav().getByRole("button", { name: /Fornecedores/ }));
    await waitFor(() => expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ category: "fornecedores" })));
    expect(screen.getByText("Fornecedores por aprovar.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Não lidas" }));
    await waitFor(() => expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ category: "fornecedores", unread: true })));

    fireEvent.click(screen.getByRole("button", { name: /Marcar fornecedores como lidas/ }));
    await waitFor(() => expect(api.markAllAsRead).toHaveBeenCalledWith("fornecedores"));
  });

  it("abrir marca como lida e vai para o registo", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("Agro Huambo registou-se no portal do fornecedor."));

    await waitFor(() => expect(api.markAsRead).toHaveBeenCalledWith("n1"));
    expect(await screen.findByText("Página de fornecedores")).toBeTruthy();
  });

  it("erro na configuração mostra mensagem legível", async () => {
    api.config.mockRejectedValue(new Error("Falhou"));
    renderPage();

    expect(await screen.findByText("Não foi possível carregar as notificações")).toBeTruthy();
  });
});
