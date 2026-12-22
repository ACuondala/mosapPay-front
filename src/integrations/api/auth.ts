import { api, clearToken, realmForRole, setStoredUser, setToken } from "./client";

/**
 * Endpoints de autenticação da API (/api/v1/auth/*).
 *
 * O front só envia os dados e mostra a resposta: validação, regras de
 * password, limite de tentativas e expiração do token são da API.
 */

/** Permissão RBAC "{módulo}.{ação}" (ex.: users.create), definida no catálogo da API. */
export interface ApiPermission {
  id: string;
  name: string;
  module: string;
  module_label: string | null;
  action: string;
  action_label: string | null;
  description: string | null;
}

export interface ApiRole {
  id: string;
  name: string;
  description: string | null;
  /** Perfil de sistema: não pode ser eliminado. */
  is_system?: boolean;
  /** Tem sempre todas as permissões; não é editável. */
  is_super_admin?: boolean;
  users_count?: number;
  permissions?: ApiPermission[];
}

export interface ApiProvince {
  id: string;
  name: string;
  /** Só quando vem pela relação do utilizador. */
  all_ecas?: boolean;
  /** Só em /provinces. */
  ecas?: ApiEca[];
}

export interface ApiEca {
  id: string;
  name: string;
  province_id: string;
  municipality_id?: string | null;
}

/** UserResource devolvido por /auth/login e /auth/me. */
export interface ApiUser {
  id: string;
  name: string;
  email: string;
  email_verified_at: string | null;
  /** false: conta desativada, não consegue entrar. */
  is_active: boolean;
  deactivated_at: string | null;
  role?: ApiRole | null;
  provinces?: ApiProvince[];
  ecas?: ApiEca[];
  created_at: string;
  updated_at: string;
}

/** LoginResource. */
export interface LoginResponse {
  access_token: string;
  token_type: "Bearer";
  expires_at: string | null;
  user: ApiUser;
}

/** Sessão (token) do utilizador autenticado: /auth/sessions. */
export interface ApiSession {
  id: number;
  /** Nome do dispositivo indicado no login. */
  device: string;
  /** É a sessão deste browser. */
  current: boolean;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

/** Nome legível do dispositivo, para a lista de sessões (ex.: "Chrome em Linux"). */
export function deviceName(ua: string = typeof navigator !== "undefined" ? navigator.userAgent : ""): string {
  const browser =
    /Edg\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : "Browser";
  const os =
    /Android/.test(ua) ? "Android"
    : /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Linux/.test(ua) ? "Linux"
    : null;
  return os ? `${browser} em ${os}` : browser;
}

interface DataEnvelope<T> {
  data: T;
}

/** Separador do login: o backoffice não aceita contas de fornecedor/vendedor, e vice-versa. */
export type LoginArea = "backoffice" | "fornecedor";

interface MessageResponse {
  message: string;
}

export const authApi = {
  /**
   * Autentica e guarda o token da sessão. Com `area`, a API só aceita contas
   * desse separador (backoffice ou fornecedor/vendedor) e recusa as outras.
   */
  async login(email: string, password: string, area?: LoginArea): Promise<ApiUser> {
    const res = await api.post<DataEnvelope<LoginResponse>>("/auth/login", {
      email,
      password,
      device_name: deviceName(),
      ...(area ? { area } : {}),
    });
    // Cada perfil guarda a sessão na sua área (backoffice, fornecedor, vendedor).
    setToken(res.data.access_token, realmForRole(res.data.user.role?.name));
    setStoredUser(res.data.user);
    return res.data.user;
  },

  async me(): Promise<ApiUser> {
    const res = await api.get<DataEnvelope<ApiUser>>("/auth/me");
    setStoredUser(res.data);
    return res.data;
  },

  /** Revoga o token na API; a sessão local é limpa mesmo que o pedido falhe. */
  async logout(): Promise<void> {
    try {
      await api.post<MessageResponse>("/auth/logout");
    } finally {
      clearToken();
    }
  },

  /** Só o nome: e-mail, perfil e âmbito são geridos pelo administrador. */
  async updateMe(payload: { name: string }): Promise<ApiUser> {
    const res = await api.patch<DataEnvelope<ApiUser>>("/auth/me", payload);
    setStoredUser(res.data);
    return res.data;
  },

  async sessions(): Promise<ApiSession[]> {
    return (await api.get<DataEnvelope<ApiSession[]>>("/auth/sessions")).data;
  },

  revokeSession(id: number): Promise<MessageResponse> {
    return api.delete<MessageResponse>(`/auth/sessions/${id}`);
  },

  revokeOtherSessions(): Promise<MessageResponse & { revoked: number }> {
    return api.delete<MessageResponse & { revoked: number }>("/auth/sessions");
  },

  forgotPassword(email: string): Promise<MessageResponse> {
    return api.post<MessageResponse>("/auth/forgot-password", { email });
  },

  resetPassword(payload: {
    token: string;
    email: string;
    password: string;
    password_confirmation: string;
  }): Promise<MessageResponse> {
    return api.post<MessageResponse>("/auth/reset-password", payload);
  },

  changePassword(payload: {
    current_password: string;
    password: string;
    password_confirmation: string;
  }): Promise<MessageResponse> {
    return api.post<MessageResponse>("/auth/change-password", payload);
  },
};
