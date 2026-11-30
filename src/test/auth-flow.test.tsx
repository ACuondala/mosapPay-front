import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, renderHook } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import type { ReactNode } from "react";
import Auth from "@/pages/Auth";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { clearToken, getStoredUser, getToken, setToken } from "@/integrations/api/client";
import { deviceName, type ApiUser } from "@/integrations/api/auth";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock("@/hooks/useOnlineStatus", () => ({ useOnlineStatus: () => true }));
vi.mock("@/assets/mosap3-logo.png", () => ({ default: "/logo.png" }));

const mockToast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));

const apiUser = (role: string): ApiUser => ({
  id: "u1",
  name: "João da Silva",
  email: "joao@mosap3.test",
  email_verified_at: null,
  is_active: true,
  deactivated_at: null,
  role: { id: "r1", name: role, description: null, permissions: [{ id: "p1", name: "farmers.view", module: "farmers", module_label: "Cadastro de Agricultores", action: "view", action_label: "Ver", description: "Cadastro de Agricultores: Ver" }] },
  provinces: [],
  ecas: [],
  created_at: "2026-10-27T00:00:00+00:00",
  updated_at: "2026-10-27T00:00:00+00:00",
});

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

const fetchMock = vi.fn();

function renderAuth() {
  return render(
    <BrowserRouter>
      <AuthProvider>
        <Auth />
      </AuthProvider>
    </BrowserRouter>,
  );
}

async function submitLogin(email: string, password: string) {
  await userEvent.type(screen.getByLabelText(/email/i), email);
  await userEvent.type(screen.getByLabelText(/^password/i), password);
  fireEvent.click(screen.getByRole("button", { name: /^entrar$/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  clearToken();
});

describe("Login", () => {
  it("envia as credenciais à API, guarda o token e entra", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse(200, {
      data: { access_token: "1|abc", token_type: "Bearer", expires_at: null, user: apiUser("admin") },
    }));

    renderAuth();
    await submitLogin("joao@mosap3.test", "Senha@123");

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true }));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/auth\/login$/);
    expect(JSON.parse(init.body)).toEqual({ email: "joao@mosap3.test", password: "Senha@123", device_name: deviceName() });
    expect(getToken()).toBe("1|abc");
    expect(getStoredUser()?.id).toBe("u1");
  });

  it("fornecedor é encaminhado para o portal do fornecedor", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse(200, {
      data: { access_token: "1|abc", token_type: "Bearer", expires_at: null, user: apiUser("fornecedor") },
    }));

    renderAuth();
    await submitLogin("joao@mosap3.test", "Senha@123");

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/fornecedor", { replace: true }));
  });

  it("mostra a mensagem da API quando as credenciais estão erradas", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse(422, {
      message: "As credenciais fornecidas estão incorretas.",
      errors: { email: ["As credenciais fornecidas estão incorretas."] },
    }));

    renderAuth();
    await submitLogin("joao@mosap3.test", "errada");

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ description: "As credenciais fornecidas estão incorretas." })),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(getToken()).toBeNull();
  });
});

describe("useAuth", () => {
  const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

  it("sem token não chama a API e fica sem sessão", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(result.current.user).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("com token restaura a sessão a partir de /auth/me", async () => {
    setToken("1|abc");
    fetchMock.mockReturnValueOnce(jsonResponse(200, { data: apiUser("tecnico_extensionista") }));

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/me$/);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer 1|abc");
    expect(result.current.user).toEqual({ id: "u1", email: "joao@mosap3.test" });
    expect(result.current.profile?.full_name).toBe("João da Silva");
    expect(result.current.roles).toEqual(["tecnico_extensionista"]);
    expect(result.current.hasPermission("farmers.view")).toBe(true);
    expect(result.current.isAdmin).toBe(false);
  });
});

describe("deviceName", () => {
  it("dá um nome legível ao browser e ao sistema", () => {
    expect(deviceName("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36")).toBe("Chrome em Linux");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0")).toBe("Edge em Windows");
    expect(deviceName("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")).toBe("Chrome em Android");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari em iOS");
    expect(deviceName("")).toBe("Browser");
  });
});
