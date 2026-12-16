import { useQuery } from "@tanstack/react-query";
import { suppliersApi } from "@/integrations/api/suppliers";

/** Prefixo das queries do stock. */
export const STOCK_KEY = ["stock"] as const;

/** Valor dos Select para "todos". */
export const ALL = "all";

export const orUndefined = (value: string) => (value === ALL ? undefined : value);

/** Empresas aprovadas, para os filtros. */
export function useApprovedSuppliers() {
  return useQuery({
    queryKey: ["suppliers", "approved-options"],
    queryFn: async () => (await suppliersApi.list({ status: "ativo", per_page: 100 })).data,
    staleTime: 5 * 60_000,
  });
}

export function useProductCategories() {
  return useQuery({ queryKey: ["product-categories"], queryFn: suppliersApi.categories, staleTime: 30 * 60_000 });
}
