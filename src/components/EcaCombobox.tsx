import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, School } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

export interface EcaOption {
  id: string;
  name: string;
  /** Texto à direita (ex.: município). */
  hint?: string;
}

interface Props {
  /** id da ECA escolhida ("" = sem escola). */
  value: string;
  onChange: (id: string) => void;
  options: EcaOption[];
  disabled?: boolean;
  /** Texto do botão quando está desativado (ex.: "Selecione a província primeiro"). */
  disabledPlaceholder?: string;
  invalid?: boolean;
}

/** Sem acentos nem maiúsculas: "sao jose" encontra "São José". */
const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const NONE = "__none__";

/**
 * Escolha da Escola de Campo com pesquisa. Filtra a lista já carregada (as
 * ECAs da província/município), por isso funciona também offline.
 */
export default function EcaCombobox({ value, onChange, options, disabled, disabledPlaceholder, invalid }: Props) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => options.find((o) => o.id === value), [options, value]);

  const label = disabled
    ? disabledPlaceholder ?? "Selecionar"
    : selected?.name ?? (options.length === 0 ? "Sem escolas registadas" : "Sem escola");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", !selected && "text-muted-foreground", invalid && "border-destructive")}
        >
          <span className="truncate">{label}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
        <Command
          filter={(itemValue, search, keywords) => {
            if (itemValue === NONE) return 1;
            const term = normalize(search);
            return [itemValue, ...(keywords ?? [])].some((k) => normalize(k).includes(term)) ? 1 : 0;
          }}
        >
          <CommandInput placeholder="Pesquisar escola de campo…" />
          <CommandList>
            <CommandEmpty>Nenhuma escola com esse nome neste município.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={NONE} onSelect={() => { onChange(""); setOpen(false); }}>
                <Check className={cn("mr-2 h-4 w-4", !value ? "opacity-100" : "opacity-0")} />
                <span className="text-muted-foreground">Sem escola</span>
              </CommandItem>
              {options.map((o) => (
                <CommandItem
                  key={o.id}
                  value={o.id}
                  keywords={[o.name, o.hint ?? ""]}
                  onSelect={() => { onChange(o.id); setOpen(false); }}
                >
                  <Check className={cn("mr-2 h-4 w-4", value === o.id ? "opacity-100" : "opacity-0")} />
                  <School className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                  <span className="truncate">{o.name}</span>
                  {o.hint && <span className="ml-auto pl-2 text-xs text-muted-foreground truncate">{o.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {options.length > 0 && (
            <p className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border">
              {options.length.toLocaleString("pt-AO")} {options.length === 1 ? "escola" : "escolas"} disponíveis
            </p>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
