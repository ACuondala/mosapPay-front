import { useMemo } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";

/**
 * Hook genérico para listagens via API Laravel com paginação, pesquisa e filtros.
 * Alternativa ao `useServerTable` quando a tabela Supabase tem RLS restritivo.
 */

export type SortDir = "asc" | "desc";

export interface ServerTableApiOptions<F extends Record<string, any> = Record<string, any>> {
  /** Endpoint da API (ex.: "pos-sale", "farmer") */
  endpoint: string;
  /** Query params customizados */
  params?: Record<string, any>;
  /** Página actual (1-based) */
  page: number;
  /** Linhas por página */
  pageSize: number;
  /** Termo de pesquisa livre */
  search?: string;
  /** Colunas onde aplicar a pesquisa */
  searchColumns?: string[];
  /** Filtros adicionais */
  filters?: F;
  /** Ordenação (ex.: "created_at:desc") */
  sort?: string;
  /** Permite desactivar enquanto não há contexto */
  enabled?: boolean;
  /** Chave extra para o cache */
  cacheKey?: unknown[];
}

export interface ServerTableApiResult<T> {
  rows: T[];
  total: number;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error?: Error;
  refetch: () => void;
}

export function useServerTableApi<T = any>(
  opts: ServerTableApiOptions
): ServerTableApiResult<T> {
  const {
    endpoint,
    params = {},
    page,
    pageSize,
    search = "",
    searchColumns = [],
    filters = {},
    sort,
    enabled = true,
    cacheKey = [],
  } = opts;

  const filtersKey = useMemo(
    () =>
      Object.entries(filters)
        .filter(([, v]) => v !== undefined && v !== "" && v !== "all")
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join("|"),
    [filters]
  );

  // `params` também pode mudar entre renders (ex.: aba activa a alterar
  // `status`) — sem isto ficar de fora da queryKey, o React Query trata como
  // "a mesma query" e nunca refaz o pedido, ficando preso aos dados da
  // primeira aba carregada.
  const paramsKey = useMemo(
    () =>
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== "" && v !== "all")
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join("|"),
    [params]
  );

  const q = useQuery<{ rows: T[]; total: number }>({
    queryKey: [
      "srvTableApi",
      endpoint,
      page,
      pageSize,
      search,
      filtersKey,
      paramsKey,
      sort ?? "",
      ...cacheKey,
    ],
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async () => {
      const queryParams: Record<string, any> = {
        ...params,
        page,
        per_page: pageSize,
        ...(sort && { order_by: sort.split(":")[0], order_dir: sort.split(":")[1] ?? "asc" }),
      };

      // Adicionar filtros
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== "" && v !== "all") {
          queryParams[k] = v;
        }
      }

      // Adicionar pesquisa se houver colunas
      if (search && searchColumns.length > 0) {
        queryParams.search = search;
        queryParams.search_columns = searchColumns.join(",");
      }

      const res = await api.get<{
        data: T[];
        meta?: { total: number };
      }>(`/${endpoint}`, queryParams);

      const rows = res.data ?? [];
      const total = res.meta?.total ?? rows.length;

      return { rows, total };
    },
  });

  return {
    rows: q.data?.rows ?? [],
    total: q.data?.total ?? 0,
    isLoading: q.isLoading,
    isFetching: q.isFetching,
    isError: q.isError,
    error: q.error ?? undefined,
    refetch: q.refetch,
  };
}
