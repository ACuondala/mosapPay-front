import { useQuery } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { suppliersApi } from "@/integrations/api/suppliers";

/** Filtro por empresa nas listas do backoffice ("all" = todas). */
export function FiltroFornecedor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useQuery({
    queryKey: ["fornecedores-filtro"],
    queryFn: () => suppliersApi.list({ per_page: 100 }),
    staleTime: 5 * 60_000,
  });
  const fornecedores = data?.data ?? [];

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-56" aria-label="Fornecedor">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todos os fornecedores</SelectItem>
        {fornecedores.map((f) => (
          <SelectItem key={f.id} value={f.id}>
            {f.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
