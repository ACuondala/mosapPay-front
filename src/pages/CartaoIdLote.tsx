import { useState, useRef, useCallback, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Search, Download, Loader2, CheckSquare, Square, CreditCard, CheckCircle2, XCircle, AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { getErrorMessage } from "@/integrations/api/client";
import { farmersApi, FARMERS_MAX_PER_PAGE, FARMER_STATUSES, type ApiFarmer, type FarmerStatus } from "@/integrations/api/farmers";
import { farmerCardsApi, type FarmerCardPrint } from "@/integrations/api/farmerCards";
import { lookupsApi } from "@/integrations/api/lookups";
import { useDebouncedValue } from "@/hooks/useServerTable";
import FarmerIdCard, { FarmerCardData } from "@/components/cartao/FarmerIdCard";
import { generateBatchPdf, DEFAULT_PRINT_LAYOUT, type PrintLayoutOptions } from "@/lib/cardExport";
import PrintLayoutDialog from "@/components/cartao/PrintLayoutDialog";
import PageHeader from "@/components/PageHeader";

interface FarmerResult {
  code: string;
  name: string;
  status: "pending" | "processing" | "success" | "error";
  error?: string;
}

/** Máximo de agricultores por lote (limite da API). */
const MAX_BATCH = 500;
const PAGE_SIZE = FARMERS_MAX_PER_PAGE;

const CartaoIdLote = () => {
  const [search, setSearch] = useState("");
  const [filterProvince, setFilterProvince] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [page, setPage] = useState(1);
  // Seleccionados por id (mantém-se entre páginas e filtros).
  const [selectedMap, setSelectedMap] = useState<Map<string, { code: string; name: string }>>(new Map());
  const [generating, setGenerating] = useState(false);
  const [printLayout, setPrintLayout] = useState<PrintLayoutOptions>(DEFAULT_PRINT_LAYOUT);
  const renderContainerRef = useRef<HTMLDivElement>(null);
  const debSearch = useDebouncedValue(search, 300);

  // Progress state
  const [progressVisible, setProgressVisible] = useState(false);
  const [progressPhase, setProgressPhase] = useState<"db" | "render" | "pdf" | "done">("db");
  const [progressCurrent, setProgressCurrent] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [results, setResults] = useState<FarmerResult[]>([]);

  const { data: provinces = [] } = useQuery({
    queryKey: ["lookups", "provinces"],
    staleTime: 10 * 60_000,
    queryFn: () => lookupsApi.provinces(),
  });

  const listQuery = useQuery({
    queryKey: ["cartao-lote-farmers", debSearch, filterProvince, filterStatus, page],
    placeholderData: keepPreviousData,
    queryFn: () => farmersApi.list({
      search: debSearch.trim() || undefined,
      province_id: filterProvince === "all" ? undefined : filterProvince,
      status: filterStatus === "all" ? undefined : (filterStatus as FarmerStatus),
      page,
      per_page: PAGE_SIZE,
    }),
  });
  const farmersLoading = listQuery.isLoading;
  const filtered = listQuery.data?.data ?? [];
  const total = listQuery.data?.meta.total ?? 0;
  const lastPage = listQuery.data?.meta.last_page ?? 1;

  useEffect(() => { setPage(1); }, [debSearch, filterProvince, filterStatus]);

  const selected = selectedMap;
  const pageAllSelected = filtered.length > 0 && filtered.every((f) => selected.has(f.id));

  const toggleAll = () => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (pageAllSelected) filtered.forEach((f) => next.delete(f.id));
      else filtered.forEach((f) => next.set(f.id, { code: f.code, name: f.full_name }));
      return next;
    });
  };

  const toggle = (f: ApiFarmer) => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(f.id)) next.delete(f.id);
      else next.set(f.id, { code: f.code, name: f.full_name });
      return next;
    });
  };

  const successCount = results.filter((r) => r.status === "success").length;
  const errorCount = results.filter((r) => r.status === "error").length;
  const progressPct = progressTotal > 0 ? Math.round((progressCurrent / progressTotal) * 100) : 0;

  const phaseLabel: Record<string, string> = {
    db: "A registar cartões na base de dados…",
    render: "A renderizar cartões…",
    pdf: "A gerar PDF…",
    done: "Concluído",
  };

  const handleGenerate = useCallback(async () => {
    if (selected.size === 0) {
      toast.error("Selecione pelo menos um agricultor");
      return;
    }
    if (selected.size > MAX_BATCH) {
      toast.error(`No máximo ${MAX_BATCH} agricultores por lote`);
      return;
    }

    const selectedFarmers = Array.from(selected.entries()).map(([id, f]) => ({ id, ...f }));
    const total = selectedFarmers.length;

    setResults(selectedFarmers.map((f) => ({ code: f.code, name: f.name, status: "processing" })));
    setProgressTotal(total);
    setProgressCurrent(0);
    setProgressPhase("db");
    setProgressVisible(true);
    setGenerating(true);

    try {
      // Fase 1: a API gera (ou reaproveita) os cartões e devolve os dados de impressão.
      let printData: FarmerCardPrint[];
      try {
        printData = await farmerCardsApi.batch(selectedFarmers.map((f) => f.id));
      } catch (batchErr) {
        const message = getErrorMessage(batchErr);
        setResults((prev) => prev.map((r) => ({ ...r, status: "error", error: message })));
        throw batchErr;
      }

      const byCode = new Map(printData.map((d) => [d.code, d]));
      setResults((prev) => prev.map((r) => (byCode.has(r.code)
        ? { ...r, status: "success" }
        : { ...r, status: "error", error: "Cartão não retornado" })));
      setProgressCurrent(total);

      // Fase 2: render dos cartões fora do ecrã
      setProgressPhase("render");
      setProgressCurrent(0);
      setProgressTotal(printData.length);

      if (printData.length === 0) {
        toast.error("Nenhum cartão gerado com sucesso");
        setProgressPhase("done");
        setGenerating(false);
        return;
      }

      const container = renderContainerRef.current;

      if (!container) throw new Error("Container não encontrado");

      const cardElements: { front: HTMLElement; back: HTMLElement }[] = [];

      for (let i = 0; i < printData.length; i++) {
        const f = printData[i];
        const token = f.card_token;

        const wrapper = document.createElement("div");
        wrapper.style.position = "absolute";
        wrapper.style.left = "-9999px";
        wrapper.style.top = "0";
        container.appendChild(wrapper);

        const frontDiv = document.createElement("div");
        frontDiv.setAttribute("data-card-side", "front");
        wrapper.appendChild(frontDiv);

        const backDiv = document.createElement("div");
        backDiv.setAttribute("data-card-side", "back");
        wrapper.appendChild(backDiv);

        const { createRoot } = await import("react-dom/client");

        const farmerData: FarmerCardData = {
          code: f.code,
          full_name: f.full_name,
          province: f.province,
          municipality: f.municipality,
          school: f.school,
          gender: f.gender,
          bi: f.bi,
          phone: f.phone,
          status: f.status ?? undefined,
          patec: f.patec != null && f.patec !== "" ? Number(f.patec) : null,
          valor_recebido: f.valor_recebido,
          saldo_final: f.saldo_final,
          registered_by_name: f.registered_by_name,
          registered_by_phone: f.registered_by_phone,
        };

        const frontRoot = createRoot(frontDiv);
        frontRoot.render(
          <FarmerIdCard farmer={farmerData} cardToken={token} side="front" />
        );

        const backRoot = createRoot(backDiv);
        backRoot.render(
          <FarmerIdCard farmer={farmerData} cardToken={token} side="back" />
        );

        await new Promise((r) => setTimeout(r, 0));

        const frontEl = frontDiv.querySelector("[data-card-side='front']") as HTMLElement || frontDiv;
        const backEl = backDiv.querySelector("[data-card-side='back']") as HTMLElement || backDiv;

        cardElements.push({ front: frontEl, back: backEl });
        setProgressCurrent(i + 1);
      }

      // Phase 3: Generate PDF
      setProgressPhase("pdf");
      setProgressCurrent(0);
      setProgressTotal(1);

      const blob = await generateBatchPdf(cardElements, printLayout);

      // Cleanup
      while (container.firstChild) container.removeChild(container.firstChild);

      setProgressCurrent(1);

      // Download
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cartoes-id-lote-${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);

      setProgressPhase("done");
      toast.success(`${printData.length} cartões gerados com sucesso`);
      if (printData.length < total) {
        toast.warning(`${total - printData.length} cartões falharam — veja o relatório`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
      setProgressPhase("done");
    }
    setGenerating(false);
  }, [selected, printLayout]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 p-4 md:p-6">
      <PageHeader title="Geração em Lote" description="Selecione agricultores para gerar cartões ID em massa" />

      {/* Progress Panel */}
      <AnimatePresence>
        {progressVisible && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
          >
            <Card className="border-primary/30">
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  {progressPhase !== "done" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : errorCount > 0 ? (
                    <AlertTriangle className="h-4 w-4 text-warning" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  )}
                  {phaseLabel[progressPhase]}
                </CardTitle>
                {progressPhase === "done" && (
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setProgressVisible(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{progressCurrent} / {progressTotal}</span>
                    <span>{progressPct}%</span>
                  </div>
                  <Progress value={progressPct} className="h-2" />
                </div>

                {/* Summary badges */}
                <div className="flex items-center gap-3">
                  <Badge variant="outline" className="gap-1">
                    <CheckCircle2 className="h-3 w-3 text-success" />
                    {successCount} sucesso
                  </Badge>
                  {errorCount > 0 && (
                    <Badge variant="destructive" className="gap-1">
                      <XCircle className="h-3 w-3" />
                      {errorCount} erro{errorCount !== 1 ? "s" : ""}
                    </Badge>
                  )}
                  {results.filter((r) => r.status === "pending").length > 0 && (
                    <Badge variant="secondary" className="gap-1">
                      {results.filter((r) => r.status === "pending").length} pendente{results.filter((r) => r.status === "pending").length !== 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>

                {/* Per-farmer results list */}
                <ScrollArea className="max-h-52">
                  <div className="divide-y rounded-md border">
                    {results.map((r) => (
                      <div key={r.code} className="flex items-center gap-2 px-3 py-2 text-sm">
                        {r.status === "pending" && <div className="h-4 w-4 rounded-full border-2 border-muted-foreground/30 flex-shrink-0" />}
                        {r.status === "processing" && <Loader2 className="h-4 w-4 animate-spin text-primary flex-shrink-0" />}
                        {r.status === "success" && <CheckCircle2 className="h-4 w-4 text-success flex-shrink-0" />}
                        {r.status === "error" && <XCircle className="h-4 w-4 text-destructive flex-shrink-0" />}
                        <span className="font-mono text-xs text-muted-foreground w-24 flex-shrink-0 truncate">{r.code}</span>
                        <span className="flex-1 truncate">{r.name}</span>
                        {r.error && (
                          <span className="text-xs text-destructive truncate max-w-[200px]" title={r.error}>{r.error}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Pesquisar..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={filterProvince} onValueChange={setFilterProvince}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Província" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas Províncias</SelectItem>
            {provinces.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-36"><SelectValue placeholder="Estado" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {FARMER_STATUSES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Selection actions */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={toggleAll}>
            {pageAllSelected ? (
              <><CheckSquare className="h-4 w-4 mr-1" /> Desmarcar página</>
            ) : (
              <><Square className="h-4 w-4 mr-1" /> Selecionar página ({filtered.length})</>
            )}
          </Button>
          <span className="text-sm text-muted-foreground">{selected.size} seleccionados{selected.size > MAX_BATCH ? ` (máx. ${MAX_BATCH})` : ""}</span>
          {selected.size > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelectedMap(new Map())}>Limpar selecção</Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <PrintLayoutDialog value={printLayout} onChange={setPrintLayout} />
          <Button onClick={handleGenerate} disabled={generating || selected.size === 0 || selected.size > MAX_BATCH}>
            {generating ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> A gerar...</>
            ) : (
              <><Download className="h-4 w-4 mr-2" /> Gerar PDF ({selected.size})</>
            )}
          </Button>
        </div>
      </div>

      {/* List */}
      {farmersLoading ? (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
      ) : (
        <div className="rounded-lg border divide-y max-h-[60vh] overflow-y-auto">
          {filtered.map((f) => (
            <div
              key={f.id}
              className={`flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30 transition-colors ${selected.has(f.id) ? "bg-primary/5" : ""}`}
              onClick={() => toggle(f)}
            >
              <Checkbox checked={selected.has(f.id)} onClick={(e) => e.stopPropagation()} onCheckedChange={() => toggle(f)} />
              <CreditCard className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{f.full_name}</p>
                <p className="text-xs text-muted-foreground">{f.code} — {f.municipality?.province?.name || "Sem província"}</p>
              </div>
              <span className="text-xs text-muted-foreground">{f.status}</span>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="p-6 text-center text-muted-foreground text-sm">Nenhum agricultor encontrado</p>
          )}
        </div>
      )}

      {lastPage > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{total.toLocaleString("pt-AO")} agricultores</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
            <span className="text-sm text-muted-foreground">{page} / {lastPage}</span>
            <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>Próximo</Button>
          </div>
        </div>
      )}

      {/* Hidden render container for PDF generation */}
      <div ref={renderContainerRef} style={{ position: "fixed", left: "-9999px", top: 0, zIndex: -1 }} />
    </motion.div>
  );
};

export default CartaoIdLote;
