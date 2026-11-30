import { api, type PaginatedResponse } from "./client";
import type { ApiUser } from "./auth";

export interface UserListParams {
  search?: string;
  role_id?: string;
  /** Sem valor: todos. */
  status?: "active" | "inactive";
  page?: number;
  per_page?: number;
}

export interface ProvinceAccess {
  id: string;
  /** true: acesso a todas as ECAs da província; false: só às ECAs em `ecas`. */
  all_ecas: boolean;
}

/** Sem password: o utilizador recebe por e-mail um link para a definir. */
export interface RegisterUserPayload {
  full_name: string;
  email: string;
  role_id: string;
  provinces: ProvinceAccess[];
  ecas: string[];
}

/**
 * Só os campos enviados são alterados; `provinces` substitui províncias e ECAs
 * em conjunto. A password é do próprio utilizador (change/forgot-password).
 */
export type UpdateUserPayload = Partial<RegisterUserPayload>;

interface DataEnvelope<T> {
  data: T;
}

/** Endpoints de utilizadores da API (/api/v1/users). Validação e permissões são da API. */
export const usersApi = {
  /** Lista paginada; pesquisa, filtros e ordenação são feitos pela API. */
  list(params: UserListParams = {}): Promise<PaginatedResponse<ApiUser>> {
    return api.get<PaginatedResponse<ApiUser>>("/users", { ...params });
  },

  async create(payload: RegisterUserPayload): Promise<ApiUser> {
    return (await api.post<DataEnvelope<ApiUser>>("/users/register", payload)).data;
  },

  async update(id: string, payload: UpdateUserPayload): Promise<ApiUser> {
    return (await api.patch<DataEnvelope<ApiUser>>(`/users/${id}`, payload)).data;
  },

  /** Os utilizadores não são apagados: são desativados e podem ser reativados. */
  async deactivate(id: string): Promise<ApiUser> {
    return (await api.patch<DataEnvelope<ApiUser>>(`/users/${id}/deactivate`)).data;
  },

  async activate(id: string): Promise<ApiUser> {
    return (await api.patch<DataEnvelope<ApiUser>>(`/users/${id}/activate`)).data;
  },
};
