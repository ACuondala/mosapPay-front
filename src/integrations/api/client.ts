import type { ApiUser } from "./auth";

export const API_URL =
  (import.meta.env.VITE_API_URL as string) ?? "http://127.0.0.1:8000/api/v1";

const TOKEN_KEY = "mosap3_token";

// O token vive num cookie de sessão (sem Expires/Max-Age): é partilhado entre
// separadores e o browser apaga-o ao fechar, obrigando a novo login. A API
// recusa também tokens expirados ou inativos (SANCTUM_EXPIRATION e
// SANCTUM_IDLE_TIMEOUT), para os browsers que restauram a sessão ao reabrir.
function getSessionCookie(name: string): string | null {
  const match = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function setSessionCookie(name: string, value: string): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Strict${secure}`;
}

function removeSessionCookie(name: string): void {
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Strict`;
}

// Restos de versões anteriores: token e user no localStorage, marcador da
// sessão offline e a cache IndexedDB com hashes de passwords.
try {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem("mosap3_user");
  removeSessionCookie("mosap3_offline_session");
  indexedDB?.deleteDatabase("mosap3-auth");
} catch {
  // Armazenamento indisponível (ex.: navegação privada).
}

export function getToken(): string | null {
  return getSessionCookie(TOKEN_KEY);
}

export function setToken(token: string): void {
  setSessionCookie(TOKEN_KEY, token);
}

export function clearToken(): void {
  removeSessionCookie(TOKEN_KEY);
  sessionUser = null;
}

// Utilizador da sessão atual, só em memória: a fonte de verdade é /auth/me.
let sessionUser: ApiUser | null = null;

/** Utilizador autenticado, para código fora de componentes React. */
export function getStoredUser(): ApiUser | null {
  return getToken() ? sessionUser : null;
}

export function setStoredUser(user: ApiUser): void {
  sessionUser = user;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const isFormData = init.body instanceof FormData;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...init,

    headers,
  });

  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message =
      typeof body?.message === "string" ? body.message : `HTTP ${res.status}`;

    // Só redirecciona quando HAVIA sessão (token expirou/foi revogado) — um
    // 401 de credenciais erradas no próprio formulário de login (sem token
    // ainda) não deve arrancar a pessoa da página, só mostrar o erro.
    if (res.status === 401 && token) {
      clearToken();
      const loginPath = window.location.pathname.startsWith("/fornecedor")
        ? "/fornecedor/login"
        : "/auth";
      if (window.location.pathname !== loginPath) {
        window.location.href = loginPath;
      }
    }

    throw new ApiError(message, res.status, body);
  }

  return body as T;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    /** Posição do primeiro e do último registo da página (null se vazia). */
    from?: number | null;
    to?: number | null;
  };
}

function buildQueryString(
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!params) return "";
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "",
  );
  if (!entries.length) return "";
  return (
    "?" +
    new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()
  );
}

export const api = {
  get<T>(
    path: string,
    params?: Record<string, string | number | boolean | undefined | null>,
  ): Promise<T> {
    return apiFetch<T>(path + buildQueryString(params));
  },

  post<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, {
      method: "POST",
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  },

  put<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, { method: "PUT", body: JSON.stringify(body) });
  },

  patch<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, { method: "PATCH", body: JSON.stringify(body) });
  },

  delete<T = void>(
    path: string,
    params?: Record<string, string | number | boolean | undefined | null>,
  ): Promise<T> {
    return apiFetch<T>(path + buildQueryString(params), { method: "DELETE" });
  },
};

/**
 * Fetches all pages from a paginated endpoint, up to maxRecords.
 * Equivalent to supabaseFetchAll but for the Laravel API.
 *
 * maxRecords default subia a exportação em massa (CSV) — o antigo tecto de
 * 10.000 cortava silenciosamente qualquer exportação com mais registos do
 * que isso, sem aviso nenhum. Concorrência subida de 4 para 8 páginas em
 * simultâneo para manter exportações de 100 mil+ registos na ordem dos
 * minutos, não dezenas de minutos.
 */
export async function fetchAllApiPages<T>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined | null> = {},
  maxRecords = 500_000,
): Promise<T[]> {
  const perPage = 1000;
  const first = await api.get<PaginatedResponse<T>>(endpoint, {
    ...params,
    per_page: perPage,
    page: 1,
  });

  const all: T[] = [...first.data];
  const lastPage = first.meta?.last_page ?? 1;

  if (lastPage <= 1 || all.length >= maxRecords)
    return all.slice(0, maxRecords);

  const CHUNK = 8;
  const pages = Array.from({ length: lastPage - 1 }, (_, i) => i + 2);

  for (let i = 0; i < pages.length; i += CHUNK) {
    if (all.length >= maxRecords) break;
    const chunk = pages.slice(i, i + CHUNK);
    const results = await Promise.all(
      chunk.map((page) =>
        api.get<PaginatedResponse<T>>(endpoint, {
          ...params,
          per_page: perPage,
          page,
        }),
      ),
    );
    for (const res of results) {
      all.push(...res.data);
      if (all.length >= maxRecords) break;
    }
  }

  return all.slice(0, maxRecords);
}

export interface InvoiceSeries {
  id: number;
  supplier_id: string | null;
  series: string;
  establishment: string;
  fiscal_year: number;
  agt_series_code: string | null;
  counter: number;
  registered_agt: boolean;
  created_at: string;
}

/**
 * Erros de validação da API (422) por campo, com a primeira mensagem de cada
 * um. Chaves como "ecas.0" ficam também agregadas na raiz ("ecas").
 */
export function getFieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 422) return {};
  const errors = (err.body as { errors?: Record<string, string[]> } | undefined)?.errors ?? {};
  const fields: Record<string, string> = {};
  for (const [key, messages] of Object.entries(errors)) {
    const message = messages?.[0];
    if (!message) continue;
    fields[key] = message;
    const root = key.split(".")[0];
    fields[root] ??= message;
  }
  return fields;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as
      { message?: string; errors?: Record<string, string[]> } | undefined;
    // Erros de validação do Laravel vêm em body.errors (por campo) — body.message
    // é só o genérico "Dados inválidos", que não diz ao utilizador qual é o problema.
    const firstFieldError = body?.errors
      ? Object.values(body.errors)[0]?.[0]
      : undefined;
    return firstFieldError ?? body?.message ?? err.message;
  }
  if (err instanceof Error) return err.message;
  return "Erro desconhecido";
}

// Invoice Series API
export const invoiceSeriesApi = {
  list: async (params?: { supplier_id?: string }) => {
    const response = await api.get<{ data: InvoiceSeries[] }>(
      "/invoice-series",
      params,
    );
    return response.data;
  },

  create: async (data: {
    series: string;
    // Só necessário para séries globais (sem supplier_id) — quando há
    // fornecedor, o backend atribui o nº automaticamente.
    establishment_number?: string;
    fiscal_year?: number;
    series_contingency_indicator?: "N" | "C";
    supplier_id?: string;
  }) => {
    const response = await api.post<{ data: InvoiceSeries }>(
      "/invoice-series",
      data,
    );
    return response.data;
  },

  consultAGT: async () => {
    const response = await api.get<{ data: unknown }>("/invoice-series/agt");
    return response.data;
  },
};
