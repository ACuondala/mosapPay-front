import { useMemo, useState } from "react";
import { BarChart3, Construction, Eye, EyeOff, FileSpreadsheet, FileText, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getErrorMessage } from "@/integrations/api/client";
import type { Mosap3PayReportParams, ReportCompare, ReportPeriod } from "@/integrations/api/mosap3payReports";
import { isNotAvailable, useMosap3PayReport, useMosap3PayReportFilters } from "@/hooks/useMosap3PayReport";
import { DEMO_FILTERS, DEMO_REPORT } from "@/components/mosap3pay-reports/demoReport";
import { exportReportPdf, exportReportXlsx } from "@/components/mosap3pay-reports/exportReport";
import {
  AgtTab,
  InsightsPanel,
  KpiGrid,
  OverviewTab,
  RankingsTab,
  RegionsTab,
} from "@/components/mosap3pay-reports/ReportSections";

const ALL = "all";
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const PERIODS: { value: ReportPeriod | "custom"; label: string }[] = [
  { value: "all", label: "Ano completo" },
  { value: "q1", label: "1.º trimestre" },
  { value: "q2", label: "2.º trimestre" },
  { value: "q3", label: "3.º trimestre" },
  { value: "q4", label: "4.º trimestre" },
  ...MONTHS.map((m, i) => ({ value: `m${i + 1}` as ReportPeriod, label: m })),
  { value: "custom", label: "Intervalo personalizado" },
];
const COMPARE: { value: ReportCompare; label: string }[] = [
  { value: "previous_period", label: "Período anterior" },
  { value: "previous_year", label: "Mesmo período do ano anterior" },
  { value: "none", label: "Sem comparação" },
];

const currentYear = new Date().getFullYear();

export default function Mosap3PayRelatorios() {
  const [year, setYear] = useState(String(currentYear));
  const [period, setPeriod] = useState<ReportPeriod | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [compare, setCompare] = useState<ReportCompare>("previous_period");
  const [supplierId, setSupplierId] = useState(ALL);
  const [provinceId, setProvinceId] = useState(ALL);
  const [ecaId, setEcaId] = useState(ALL);
  const [demo, setDemo] = useState(false);

  const custom = period === "custom";
  const customInvalid = custom && (!dateFrom || !dateTo || dateFrom > dateTo);

  const params: Mosap3PayReportParams = {
    ...(custom ? { date_from: dateFrom, date_to: dateTo } : { year: Number(year), period }),
    compare,
    supplier_id: supplierId === ALL ? undefined : supplierId,
    province_id: provinceId === ALL ? undefined : provinceId,
    eca_id: ecaId === ALL ? undefined : ecaId,
  };

  const filtersQuery = useMosap3PayReportFilters();
  const reportQuery = useMosap3PayReport(params, !demo && !customInvalid);

  const notAvailable = isNotAvailable(filtersQuery.error) || isNotAvailable(reportQuery.error);
  const options = demo ? DEMO_FILTERS : filtersQuery.data;
  const report = demo ? DEMO_REPORT : reportQuery.data;

  const years = options?.years.length ? options.years : [currentYear];
  const suppliers = useMemo(
    () => (options?.suppliers ?? []).filter((s) => provinceId === ALL || s.province_id === provinceId),
    [options, provinceId],
  );
  const ecas = useMemo(
    () => (provinceId === ALL ? [] : (options?.ecas ?? []).filter((e) => e.province_id === provinceId)),
    [options, provinceId],
  );

  const changeProvince = (v: string) => {
    setProvinceId(v);
    setEcaId(ALL);
    if (v !== ALL && supplierId !== ALL) {
      const s = options?.suppliers.find((x) => x.id === supplierId);
      if (s && s.province_id !== v) setSupplierId(ALL);
    }
  };

  const reset = () => {
    setYear(String(years[0] ?? currentYear));
    setPeriod("all");
    setDateFrom("");
    setDateTo("");
    setCompare("previous_period");
    setSupplierId(ALL);
    setProvinceId(ALL);
    setEcaId(ALL);
  };

  const canExport = !!report && !demo;
  const onPdf = () => {
    if (report && !exportReportPdf(report)) toast.error("O navegador bloqueou a janela de impressão. Permita pop-ups para este site.");
  };
  const onXlsx = () => {
    if (!report) return;
    try {
      exportReportXlsx(report);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  const otherError = !demo && !notAvailable && (reportQuery.error || filtersQuery.error);

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold md:text-2xl">
            <BarChart3 className="h-5 w-5 text-primary" /> Relatórios de Vendas
          </h1>
          <p className="text-sm text-muted-foreground">
            Receita, notas de crédito, IVA e desempenho por região, fornecedor e produto
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => reportQuery.refetch()}
            disabled={demo || reportQuery.isFetching}
            aria-label="Actualizar"
          >
            <RefreshCw className={`h-4 w-4 ${reportQuery.isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button variant="outline" size="sm" onClick={onXlsx} disabled={!canExport}>
            <FileSpreadsheet className="mr-1 h-4 w-4" /> Excel
          </Button>
          <Button size="sm" onClick={onPdf} disabled={!canExport}>
            <FileText className="mr-1 h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      {notAvailable && !demo && (
        <Alert>
          <Construction className="h-4 w-4" />
          <AlertTitle>Relatórios de vendas em preparação</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              O módulo de vendas POS ainda não está disponível na API. Quando estiver, esta página mostra os dados
              reais automaticamente.
            </p>
            <Button variant="outline" size="sm" onClick={() => setDemo(true)}>
              <Eye className="mr-1 h-4 w-4" /> Ver com dados de exemplo
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {demo && (
        <Alert variant="destructive">
          <Eye className="h-4 w-4" />
          <AlertTitle>Pré-visualização com dados fictícios</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>Os números abaixo são exemplos e não representam vendas reais. A exportação está desactivada.</span>
            <Button variant="outline" size="sm" onClick={() => setDemo(false)}>
              <EyeOff className="mr-1 h-4 w-4" /> Sair da pré-visualização
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {otherError && (
        <Alert variant="destructive">
          <AlertTitle>Não foi possível carregar o relatório</AlertTitle>
          <AlertDescription>{getErrorMessage(reportQuery.error ?? filtersQuery.error)}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <div className="space-y-1">
            <Label htmlFor="r-year">Ano</Label>
            <Select value={year} onValueChange={setYear} disabled={custom}>
              <SelectTrigger id="r-year"><SelectValue /></SelectTrigger>
              <SelectContent>
                {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-period">Período</Label>
            <Select value={period} onValueChange={(v) => setPeriod(v as ReportPeriod | "custom")}>
              <SelectTrigger id="r-period"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {custom && (
            <>
              <div className="space-y-1">
                <Label htmlFor="r-from">De</Label>
                <Input id="r-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r-to">Até</Label>
                <Input id="r-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
              </div>
            </>
          )}
          <div className="space-y-1">
            <Label htmlFor="r-compare">Comparar com</Label>
            <Select value={compare} onValueChange={(v) => setCompare(v as ReportCompare)}>
              <SelectTrigger id="r-compare"><SelectValue /></SelectTrigger>
              <SelectContent>
                {COMPARE.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-province">Província</Label>
            <Select value={provinceId} onValueChange={changeProvince}>
              <SelectTrigger id="r-province"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {(options?.provinces ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-eca">ECA</Label>
            <Select value={ecaId} onValueChange={setEcaId} disabled={provinceId === ALL}>
              <SelectTrigger id="r-eca"><SelectValue placeholder={provinceId === ALL ? "Escolha a província" : "Todas"} /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {ecas.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="r-supplier">Fornecedor</Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger id="r-supplier"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos</SelectItem>
                {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button variant="ghost" size="sm" onClick={reset} className="w-full">
              <RotateCcw className="mr-1 h-4 w-4" /> Limpar
            </Button>
          </div>
          {custom && customInvalid && (
            <p className="col-span-full text-xs text-amber-700">Indique as duas datas (a inicial não pode ser posterior à final).</p>
          )}
        </CardContent>
      </Card>

      {report && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="outline">{report.period.label}</Badge>
          {report.compare_period && <span>comparado com <b>{report.compare_period.label}</b></span>}
          {report.filters.map((f) => <Badge key={f} variant="secondary">{f}</Badge>)}
          {reportQuery.isFetching && !demo && <span className="text-xs">a actualizar…</span>}
        </div>
      )}

      {!report && reportQuery.isLoading && !notAvailable && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7" aria-label="A carregar">
          {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}

      {report && (
        <>
          <KpiGrid kpis={report.kpis} status={report.sales_status} />
          <InsightsPanel insights={report.insights} />
          <Tabs defaultValue="overview">
            <TabsList className="flex-wrap">
              <TabsTrigger value="overview">Visão geral</TabsTrigger>
              <TabsTrigger value="regions">Regiões</TabsTrigger>
              <TabsTrigger value="rankings">Rankings</TabsTrigger>
              <TabsTrigger value="agt">Fiscal (AGT)</TabsTrigger>
            </TabsList>
            <TabsContent value="overview"><OverviewTab report={report} /></TabsContent>
            <TabsContent value="regions"><RegionsTab report={report} /></TabsContent>
            <TabsContent value="rankings"><RankingsTab report={report} /></TabsContent>
            <TabsContent value="agt"><AgtTab report={report} /></TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
