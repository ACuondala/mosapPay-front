import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { FileText, Printer, Filter, Calendar, Users, Wallet, Gift, Wheat, BarChart3, Beef, Loader2, type LucideIcon } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Calendar as CalendarUI } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import ReportPreview from "@/components/reports/ReportPreview";
import { EmptyState } from "@/components/ui/empty-state";
import { getErrorMessage } from "@/integrations/api/client";
import { useReportFilters, type ReportFilters } from "@/hooks/useReportData";

const ICONS: Record<string, LucideIcon> = {
  agricultores_estado: Users,
  incentivos_distribuidos: Gift,
  saldos_agricultores: Wallet,
  producao_provincia: Wheat,
  pecuaria_provincia: Beef,
};

const ALL = "all";
const EMPTY_FILTERS: ReportFilters = { provinceId: "", municipalityId: "", ecaId: "", status: "" };

const Relatorios = () => {
  const { data: options, isLoading: loadingOptions, error: optionsError } = useReportFilters();
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [filters, setFilters] = useState<ReportFilters>(EMPTY_FILTERS);
  // Filtros do relatório gerado: mudar os filtros só tem efeito ao gerar de novo.
  const [generated, setGenerated] = useState<{ type: string; filters: ReportFilters } | null>(null);

  const set = (patch: Partial<ReportFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const municipalities = useMemo(
    () => (options?.municipalities ?? []).filter((m) => !filters.provinceId || m.province_id === filters.provinceId),
    [options, filters.provinceId],
  );
  const ecas = useMemo(
    () =>
      (options?.ecas ?? []).filter(
        (e) =>
          (!filters.provinceId || e.province_id === filters.provinceId) &&
          (!filters.municipalityId || e.municipality_id === filters.municipalityId),
      ),
    [options, filters.provinceId, filters.municipalityId],
  );
  const selectedType = options?.types.find((t) => t.id === selectedReport);

  const handleGenerate = () => {
    if (selectedReport) setGenerated({ type: selectedReport, filters });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Relatórios</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Relatórios cruzados por província e ECA, com análise automática e impressão em PDF
          </p>
        </div>
        {generated && (
          <Button className="gap-2" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Imprimir PDF
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-4 print:hidden">
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BarChart3 className="h-4 w-4 text-primary" />
              Tipo de Relatório
            </div>
            {loadingOptions ? (
              <div className="flex items-center text-sm text-muted-foreground py-4">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> A carregar…
              </div>
            ) : optionsError ? (
              <p className="text-sm text-destructive">{getErrorMessage(optionsError)}</p>
            ) : (
              <div className="space-y-2">
                {options?.types.map((rt) => {
                  const Icon = ICONS[rt.id] ?? FileText;
                  return (
                    <button
                      key={rt.id}
                      onClick={() => setSelectedReport(rt.id)}
                      className={cn(
                        "w-full text-left p-3 rounded-lg border transition-all flex items-start gap-3",
                        selectedReport === rt.id ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border hover:bg-muted/50",
                      )}
                    >
                      <div
                        className={cn(
                          "h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0",
                          selectedReport === rt.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{rt.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{rt.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Filter className="h-4 w-4 text-primary" />
                Filtros
              </div>
              <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setFilters(EMPTY_FILTERS)}>
                Limpar
              </Button>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Período</Label>
              <div className="grid grid-cols-2 gap-2">
                {(["dateFrom", "dateTo"] as const).map((k) => (
                  <Popover key={k}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className={cn("justify-start text-left text-xs h-9", !filters[k] && "text-muted-foreground")}>
                        <Calendar className="h-3 w-3 mr-1" />
                        {filters[k] ? format(filters[k]!, "dd/MM/yyyy") : k === "dateFrom" ? "De" : "Até"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarUI mode="single" selected={filters[k]} onSelect={(d) => set({ [k]: d })} initialFocus className="p-3 pointer-events-auto" />
                    </PopoverContent>
                  </Popover>
                ))}
              </div>
              {selectedType && (
                <p className="text-[11px] text-muted-foreground">
                  {selectedType.date_filter ? `Filtra pela ${selectedType.date_filter.toLowerCase()}.` : "Este relatório usa valores acumulados (sem período)."}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Província</Label>
              <Select
                value={filters.provinceId || ALL}
                onValueChange={(v) => set({ provinceId: v === ALL ? "" : v, municipalityId: "", ecaId: "" })}
              >
                <SelectTrigger className="h-9 text-xs" aria-label="Província"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as províncias ({options?.provinces.length ?? 0})</SelectItem>
                  {options?.provinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Município</Label>
              <Select value={filters.municipalityId || ALL} onValueChange={(v) => set({ municipalityId: v === ALL ? "" : v, ecaId: "" })}>
                <SelectTrigger className="h-9 text-xs" aria-label="Município"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todos os municípios ({municipalities.length})</SelectItem>
                  {municipalities.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">ECA (Escola de Campo)</Label>
              <Select value={filters.ecaId || ALL} onValueChange={(v) => set({ ecaId: v === ALL ? "" : v })}>
                <SelectTrigger className="h-9 text-xs" aria-label="ECA"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as ECAs ({ecas.length})</SelectItem>
                  {ecas.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Estado do Agricultor</Label>
              <Select value={filters.status || ALL} onValueChange={(v) => set({ status: v === ALL ? "" : v })}>
                <SelectTrigger className="h-9 text-xs" aria-label="Estado"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todos os estados</SelectItem>
                  {options?.statuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.value} ({new Intl.NumberFormat("pt-AO").format(s.total)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Sem região escolhida o relatório compara as províncias; com província, município ou ECA compara as ECAs.
            </p>

            <Button className="w-full gap-2" onClick={handleGenerate} disabled={!selectedReport}>
              <FileText className="h-4 w-4" />
              Gerar Relatório
            </Button>
          </Card>
        </div>

        <div className="lg:col-span-2">
          {generated ? (
            <ReportPreview reportType={generated.type} filters={generated.filters} />
          ) : (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <Card className="min-h-[400px] flex items-center justify-center">
                <EmptyState
                  icon={FileText}
                  title="Selecione um relatório"
                  description="Escolha o tipo de relatório, aplique os filtros e clique em Gerar Relatório. A análise automática destaca concentrações, pendentes, cobertura e regiões abaixo da média."
                />
              </Card>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Relatorios;
