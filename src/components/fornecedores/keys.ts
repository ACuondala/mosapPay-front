/** Chaves do react-query e ajudas partilhadas pelo módulo de fornecedores. */
export const SUPPLIERS_KEY = ["suppliers"] as const;

export const storesKey = (supplierId: string) => [...SUPPLIERS_KEY, supplierId, "stores"] as const;

/** "" → null, para limpar campos opcionais na API. */
export const orNull = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

export const formatQty = (n: number) => new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 3 }).format(n);

/** Listagens alimentadas pelo registo público: sempre a pedir dados novos. */
export const LIVE = { staleTime: 0, refetchOnWindowFocus: true } as const;

/** Aceita "25 000,50", "25000.50" ou "25.000,50". */
export const toNumber = (v: string) => {
  const s = v.trim().replace(/\s/g, "");
  if (!s) return NaN;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return Number(normalized);
};
