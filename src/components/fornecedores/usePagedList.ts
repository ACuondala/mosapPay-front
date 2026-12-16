import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { PaginatedResponse } from "@/integrations/api/client";
import type { SupplierListParams } from "@/integrations/api/suppliers";

export const PAGE_SIZE = 15;

/**
 * Página de uma lista do fornecedor: a pesquisa e a paginação são feitas
 * pela API. A pesquisa espera 300 ms e volta à página 1; se a página deixar
 * de existir (ex.: eliminou o último da última página), recua.
 */
export function usePagedList<R extends PaginatedResponse<unknown>>(
  key: readonly unknown[],
  fetchPage: ((params: SupplierListParams) => Promise<R>) | undefined,
  pageSize = PAGE_SIZE,
) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const id = setTimeout(() => { setTerm(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const query = useQuery({
    queryKey: [...key, "page", { page, term, pageSize }],
    queryFn: () => fetchPage!({ page, per_page: pageSize, search: term || undefined }),
    enabled: !!fetchPage,
    placeholderData: keepPreviousData,
  });

  const last = query.data?.meta.last_page ?? 1;
  useEffect(() => {
    if (page > last) setPage(last);
  }, [page, last]);

  return { query, page, setPage, search, setSearch, term };
}
