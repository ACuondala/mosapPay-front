import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Utilizadores from "@/pages/Utilizadores";
import type { ApiUser } from "@/integrations/api/auth";

const fetchMock = vi.fn();

const user = (overrides: Partial<ApiUser>): ApiUser => ({
  id: "u1",
  name: "Ana Técnica",
  email: "ana@mosap3.test",
  email_verified_at: null,
  is_active: true,
  deactivated_at: null,
  role: { id: "r1", name: "tecnico_extensionista", description: "Técnico Extensionista" },
  provinces: [{ id: "p1", name: "Benguela", all_ecas: false }],
  ecas: [{ id: "e1", name: "ECA Lobito", province_id: "p1" }],
  created_at: "2026-10-27T00:00:00+00:00",
  updated_at: "2026-10-27T00:00:00+00:00",
  ...overrides,
});

function page(users: ApiUser[], total = users.length) {
  return Promise.resolve(
    new Response(
      JSON.stringify({
        data: users,
        meta: { current_page: 1, last_page: 1, per_page: 10, total, from: users.length ? 1 : null, to: users.length },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Utilizadores />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  // O jsdom não tem ResizeObserver, usado pelos componentes Radix (checkbox, scroll-area).
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const rolesList = [
  { id: "r1", name: "tecnico_extensionista", description: "Técnico Extensionista" },
  { id: "r2", name: "admin", description: "Administrador" },
];

/** /roles devolve os perfis; /users devolve `users()` (chamada a cada pedido). */
function serve(users: () => ApiUser[]) {
  fetchMock.mockImplementation((url: string) =>
    new URL(url).pathname.endsWith("/roles")
      ? Promise.resolve(new Response(JSON.stringify({ data: rolesList }), { status: 200 }))
      : page(users()),
  );
}

const usersCalls = () =>
  fetchMock.mock.calls.map(([url]) => new URL(url)).filter((url) => url.pathname.endsWith("/users"));

describe("Utilizadores", () => {
  it("mostra os utilizadores devolvidos pela API", async () => {
    const admin = user({ id: "u2", name: "Zé Admin", email: "admin@mosap3.test", role: rolesList[1], provinces: [], ecas: [] });
    serve(() => [user({}), admin]);

    renderPage();

    expect(await screen.findByText("Ana Técnica")).toBeInTheDocument();
    expect(screen.getByText("ana@mosap3.test")).toBeInTheDocument();
    expect(screen.getByText("Técnico Extensionista")).toBeInTheDocument();
    expect(screen.getByText("Benguela")).toBeInTheDocument();
    expect(screen.getByText("ECA Lobito")).toBeInTheDocument();
    expect(screen.getByText("Administrador")).toBeInTheDocument();
    expect(screen.getByText("Sem acesso a províncias")).toBeInTheDocument();
    expect(screen.getByText("AT")).toBeInTheDocument();
    expect(screen.getByText("1–2 de 2 utilizadores")).toBeInTheDocument();

    const [url] = usersCalls();
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("per_page")).toBe("10");
    expect(url.searchParams.has("role_id")).toBe(false);
  });

  it("resume as províncias a mais em +N", async () => {
    const provinces = ["Bengo", "Benguela", "Huíla", "Luanda"].map((name, i) => ({ id: `p${i}`, name, all_ecas: true }));
    serve(() => [user({ provinces, ecas: [] })]);

    renderPage();

    expect(await screen.findByText("Bengo")).toBeInTheDocument();
    expect(screen.getByText("Benguela")).toBeInTheDocument();
    expect(screen.queryByText("Huíla")).not.toBeInTheDocument();
    expect(screen.getByText("+2")).toBeInTheDocument();
  });

  it("a pesquisa é enviada à API e pode ser limpa", async () => {
    let results = [user({})];
    serve(() => results);
    renderPage();
    await screen.findByText("Ana Técnica");

    results = [];
    await userEvent.type(screen.getByPlaceholderText(/pesquisar/i), "zé");

    await waitFor(() => expect(usersCalls().at(-1)!.searchParams.get("search")).toBe("zé"));
    expect(await screen.findByText("Nenhum utilizador encontrado")).toBeInTheDocument();

    results = [user({})];
    await userEvent.click(screen.getAllByRole("button", { name: /limpar filtros/i })[0]);

    expect(await screen.findByText("Ana Técnica")).toBeInTheDocument();
    expect(usersCalls().at(-1)!.searchParams.has("search")).toBe(false);
    expect(screen.getByPlaceholderText(/pesquisar/i)).toHaveValue("");
  });

  it("sem utilizadores mostra o convite para criar o primeiro", async () => {
    serve(() => []);
    renderPage();

    expect(await screen.findByText("Nenhum utilizador registado")).toBeInTheDocument();
  });

  it("não guarda a listagem no browser: voltar à página pede de novo à API", async () => {
    serve(() => [user({})]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
    const view = () => (
      <QueryClientProvider client={client}>
        <Utilizadores />
      </QueryClientProvider>
    );

    const { unmount } = render(view());
    await screen.findByText("Ana Técnica");
    unmount();

    render(view());
    await screen.findByText("Ana Técnica");

    expect(usersCalls()).toHaveLength(2);
  });

  it("mostra o erro da API", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ message: "Apenas administradores podem listar utilizadores." }), { status: 403 })),
    );

    renderPage();

    expect(await screen.findByText(/Apenas administradores podem listar utilizadores\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeInTheDocument();
  });
});

describe("Utilizadores — criar, editar e apagar", () => {
  const ana = user({});
  const roles = [
    { id: "r1", name: "tecnico_extensionista", description: "Técnico Extensionista" },
    { id: "r2", name: "admin", description: "Administrador" },
  ];
  const provinces = [
    { id: "p1", name: "Benguela", ecas: [{ id: "e1", name: "ECA Lobito", province_id: "p1" }] },
    { id: "p2", name: "Luanda", ecas: [] },
  ];

  const json = (status: number, body?: unknown) =>
    Promise.resolve(
      status === 204
        ? new Response(null, { status })
        : new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
    );

  /** Responde conforme o método e a rota; `write` trata as escritas. */
  function routeApi(write: (method: string, path: string, body: unknown) => Promise<Response>, users: ApiUser[] = [ana]) {
    fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
      const { pathname } = new URL(url);
      const method = init.method ?? "GET";
      if (method === "GET" && pathname.endsWith("/users")) return page(users);
      if (method === "GET" && pathname.endsWith("/roles")) return json(200, { data: roles });
      if (method === "GET" && pathname.endsWith("/provinces")) return json(200, { data: provinces });
      return write(method, pathname, init.body ? JSON.parse(init.body as string) : undefined);
    });
  }

  const writes = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method && init.method !== "GET")
      .map(([url, init]) => ({ method: init.method, path: new URL(url).pathname, body: init.body ? JSON.parse(init.body) : undefined }));

  it("criar: envia o formulário e mostra os erros da API junto de cada campo", async () => {
    routeApi(() =>
      json(422, {
        message: "Este e-mail já está registado.",
        errors: { email: ["Este e-mail já está registado."], role_id: ["O campo perfil é obrigatório."] },
      }),
    );
    renderPage();
    await screen.findByText("Ana Técnica");

    await userEvent.click(screen.getByRole("button", { name: /novo utilizador/i }));
    await userEvent.type(screen.getByLabelText(/nome completo/i), "Bruno Campos");
    await userEvent.type(screen.getByLabelText(/^email/i), "ana@mosap3.test");
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Luanda" }));
    await userEvent.click(screen.getByRole("button", { name: /criar e enviar convite/i }));

    expect(await screen.findByText("Este e-mail já está registado.")).toBeInTheDocument();
    expect(screen.getByText("O campo perfil é obrigatório.")).toBeInTheDocument();
    expect(writes()).toEqual([
      {
        method: "POST",
        path: expect.stringMatching(/\/users\/register$/),
        body: {
          full_name: "Bruno Campos",
          email: "ana@mosap3.test",
          role_id: "",
          provinces: [{ id: "p2", all_ecas: false }],
          ecas: [],
        },
      },
    ]);
  });

  it("editar: pré-preenche com os dados do utilizador e envia PATCH", async () => {
    routeApi(() => json(200, { data: { ...ana, name: "Ana Campos" } }));
    renderPage();
    await screen.findByText("Ana Técnica");

    await userEvent.click(screen.getByRole("button", { name: /editar ana técnica/i }));
    const name = screen.getByLabelText(/nome completo/i);
    expect(name).toHaveValue("Ana Técnica");
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: "Benguela" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "ECA Lobito" })).toBeChecked();

    await userEvent.clear(name);
    await userEvent.type(name, "Ana Campos");
    await userEvent.click(screen.getByRole("button", { name: /guardar alterações/i }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      method: "PATCH",
      path: expect.stringMatching(/\/users\/u1$/),
      body: {
        full_name: "Ana Campos",
        email: "ana@mosap3.test",
        role_id: "r1",
        provinces: [{ id: "p1", all_ecas: false }],
        ecas: ["e1"],
      },
    });
  });

  it("desativar: pede confirmação e envia PATCH /deactivate", async () => {
    routeApi(() => json(200, { data: { ...ana, is_active: false, deactivated_at: "2026-10-27T12:00:00+00:00" } }));
    renderPage();
    await screen.findByText("Ana Técnica");

    expect(screen.queryByRole("button", { name: /apagar/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /desativar ana técnica/i }));
    expect(await screen.findByText("Desativar Ana Técnica?")).toBeInTheDocument();
    expect(writes()).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: /^desativar$/i }));

    await waitFor(() =>
      expect(writes()).toEqual([{ method: "PATCH", path: expect.stringMatching(/\/users\/u1\/deactivate$/), body: undefined }]),
    );
  });

  it("conta desativada: mostra o selo e reativa sem confirmação", async () => {
    const inactive = { ...ana, is_active: false, deactivated_at: "2026-10-27T12:00:00+00:00" };
    routeApi(() => json(200, { data: ana }), [inactive]);
    renderPage();
    await screen.findByText("Ana Técnica");

    expect(screen.getByText("Desativado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /desativar ana técnica/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /reativar ana técnica/i }));

    await waitFor(() =>
      expect(writes()).toEqual([{ method: "PATCH", path: expect.stringMatching(/\/users\/u1\/activate$/), body: undefined }]),
    );
  });
});
