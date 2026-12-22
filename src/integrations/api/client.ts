import type { ApiUser } from "./auth";

export const API_URL =
  (import.meta.env.VITE_API_URL as string) ?? "http://127.0.0.1:8000/api/v1";

/**
 * Uma sessão por área, para o backoffice, o fornecedor e o vendedor poderem
 * estar abertos ao mesmo tempo no mesmo computador: cada área tem o seu
 * cookie e a área é escolhida pelo endereço da página.
 */
export type SessionRealm = "backoffice" | "fornecedor" | "vendedor";

const TOKEN_PREFIX = "mosap3_token_";
const LEGACY_TOKEN_KEY = "mosap3_token";

/** Área da conta, pelo perfil devolvido pela API. */
export function realmForRole(role: string | null | undefined): SessionRealm {
  if (role === "vendedor") return "vendedor";
  if (role === "fornecedor") return "fornecedor";
  return "backoffice";
}

/**
 * Áreas cuja sessão a página atual usa, por ordem de preferência. O terminal
 * de vendas é do vendedor (ou do fornecedor, se não houver vendedor); o resto
 * do portal é do fornecedor (ou do vendedor, que lá só vê o POS).
 */
export function pageRealms(
  pathname: string = window.location.pathname,
  search: string = window.location.search,
): SessionRealm[] {
  if (pathname.startsWith("/fornecedor/pos/venda")) return ["vendedor", "fornecedor"];
  const supplierLogin = pathname === "/auth" && new URLSearchParams(search).get("profile") === "fornecedor";
  if (pathname.startsWith("/fornecedor") || supplierLogin) return ["fornecedor", "vendedor"];
  return ["backoffice"];
}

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

// Restos de versões anteriores: token e user no localStorage, o cookie único
// (antes das sessões por área), o marcador da sessão offline e a cache
// IndexedDB com hashes de passwords.
try {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem("mosap3_user");
  removeSessionCookie(LEGACY_TOKEN_KEY);
  removeSessionCookie("mosap3_offline_session");
  indexedDB?.deleteDatabase("mosap3-auth");
} catch {
  // Armazenamento indisponível (ex.: navegação privada).
}

/** Área cuja sessão a página atual está a usar (null = nenhuma aberta). */
export function activeRealm(): SessionRealm | null {
  return pageRealms().find((realm) => getSessionCookie(TOKEN_PREFIX + realm)) ?? null;
}

/** Token da sessão que a página atual usa. */
export function getToken(): string | null {
  const realm = activeRealm();
  return realm ? getSessionCookie(TOKEN_PREFIX + realm) : null;
}

/** Identifica a sessão em uso (área + token), para saber quando muda. */
export function sessionKey(realm: SessionRealm | null = activeRealm()): string {
  return realm ? `${realm}:${getSessionCookie(TOKEN_PREFIX + realm) ?? ""}` : "";
}

export function setToken(token: string, realm: SessionRealm): void {
  setSessionCookie(TOKEN_PREFIX + realm, token);
}

/** Termina a sessão da área em uso; as das outras áreas ficam abertas. */
export function clearToken(realm: SessionRealm | null = activeRealm()): void {
  if (realm) removeSessionCookie(TOKEN_PREFIX + realm);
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

export const NETWORK_ERROR_MESSAGE =
  "Não foi possível ligar ao servidor. Verifique a ligação à internet e tente novamente.";

/** Mensagem por estado HTTP, quando a API não manda uma legível. */
const STATUS_MESSAGES: Record<number, string> = {
  400: "O pedido não é válido. Verifique os dados e tente novamente.",
  401: "A sua sessão terminou. Inicie sessão novamente.",
  403: "Não tem permissão para realizar esta ação.",
  404: "O registo ou a página pedida não existe.",
  405: "Esta operação não é permitida.",
  409: "Os dados foram alterados entretanto. Atualize a página e tente novamente.",
  413: "O ficheiro ou os dados enviados são demasiado grandes.",
  419: "A sua sessão expirou. Atualize a página e tente novamente.",
  422: "Os dados enviados não são válidos. Verifique os campos assinalados.",
  429: "Demasiados pedidos seguidos. Aguarde um momento e tente novamente.",
  503: "O serviço está temporariamente indisponível. Tente novamente dentro de momentos.",
};

const SERVER_ERROR_MESSAGE =
  "Ocorreu um erro no servidor. Tente novamente dentro de momentos; se persistir, contacte o suporte.";

/** Mensagens por omissão do Laravel/Symfony, em inglês: trocadas pela do estado. */
const TECHNICAL_MESSAGE =
  /^(unauthenticated|this action is unauthorized|too many attempts|not found|server error|forbidden|method not allowed|the given data was invalid|csrf token mismatch|page expired|service unavailable)\.?$|could not be found|is not supported for route|SQLSTATE|exception/i;

/**
 * Mensagem para o utilizador final. Os erros 5xx nunca mostram o texto do
 * servidor (em modo debug traz SQL e nomes de classes).
 */
export function readableErrorMessage(status: number, body: unknown): string {
  if (status >= 500) return STATUS_MESSAGES[status] ?? SERVER_ERROR_MESSAGE;

  const message = (body as { message?: unknown } | undefined)?.message;
  if (typeof message === "string" && message.trim() && !TECHNICAL_MESSAGE.test(message.trim())) {
    return message;
  }

  return STATUS_MESSAGES[status] ?? "Não foi possível concluir a operação. Tente novamente.";
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const realm = activeRealm();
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

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch (err) {
    // Sem resposta: sem rede, servidor desligado ou bloqueado (CORS).
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(NETWORK_ERROR_MESSAGE, 0);
  }

  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = readableErrorMessage(res.status, body);

    // Só redirecciona quando HAVIA sessão (token expirou/foi revogado) — um
    // 401 de credenciais erradas no próprio formulário de login (sem token
    // ainda) não deve arrancar a pessoa da página, só mostrar o erro.
    if (res.status === 401 && token) {
      clearToken(realm);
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
    // err.message já é legível (ver readableErrorMessage).
    return err.status >= 500 ? err.message : firstFieldError ?? err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return "Ocorreu um erro inesperado. Tente novamente.";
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
