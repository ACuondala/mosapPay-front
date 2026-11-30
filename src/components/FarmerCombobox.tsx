import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { farmersApi, type ApiFarmer, type FarmerStatus } from "@/integrations/api/farmers";
import { useDebouncedValue } from "@/hooks/useServerTable";

export type FarmerOption = ApiFarmer;

interface Props {
  /** Código do agricultor escolhido. */
  value: string;
  onChange: (code: string, farmer?: FarmerOption) => void;
  placeholder?: string;
  /** Só agricultores neste estado; por defeito, os ativos. null = todos. */
  status?: FarmerStatus | null;
}

const RESULT_LIMIT = 100;

/**
 * Combobox de produtor com pesquisa na API (/farmers: nome, código, BI ou
 * telefone). Por defeito mostra os produtores com estado "Ativo"; a API só
 * devolve os das províncias/ECAs a que o utilizador tem acesso.
 */
export default function FarmerCombobox({ value, onChange, placeholder = "Selecionar produtor", status = "Ativo" }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);

  const { data, isFetching } = useQuery({
    queryKey: ["farmer_combobox", debouncedQuery, status],
    enabled: open,
    queryFn: () => farmersApi.list({
      status: status ?? undefined,
      search: debouncedQuery.trim() || undefined,
      per_page: RESULT_LIMIT,
    }),
  });
  const options = data?.data ?? [];
  const total = data?.meta.total ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
          <span className="truncate">{value ? (selectedLabel || value) : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Pesquisar por nome, código, BI ou telefone..." value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>{isFetching ? "A pesquisar..." : status ? `Nenhum produtor com estado "${status}"` : "Sem resultados"}</CommandEmpty>
            <CommandGroup>
              {options.map((f) => (
                <CommandItem
                  key={f.id}
                  value={f.code}
                  onSelect={() => {
                    onChange(f.code, f);
                    setSelectedLabel(`${f.code} · ${f.full_name}`);
                    setOpen(false);
                  }}
                >
                  <Check className={cn("mr-2 h-4 w-4", value === f.code ? "opacity-100" : "opacity-0")} />
                  <span className="font-mono text-xs text-muted-foreground mr-2">{f.code}</span>
                  <span className="truncate">{f.full_name}</span>
                  {f.municipality && <span className="ml-auto pl-2 text-xs text-muted-foreground truncate">{f.municipality.name}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
            {total > options.length && (
              <p className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border">
                A mostrar {options.length} de {total} — pesquise para refinar.
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
