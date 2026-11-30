import { useState, useMemo, useRef } from "react";
import { Users, Layers, MapPin, TreePine, Upload, FileCheck, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@/integrations/api/client";
import { lookupsApi } from "@/integrations/api/lookups";
import { incentivesApi, type BatchFileRow, type BatchPayload, type BatchRowResult } from "@/integrations/api/incentives";
import { toast } from "@/hooks/use-toast";
import { FARMERS_KEY } from "@/hooks/useFarmers";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

type Scope = "eca" | "provincia";
type InputMode = "manual" | "file";

const SCOPE_OPTIONS: { value: Scope; label: string; icon: typeof TreePine }[] = [
  { value: "eca", label: "Escola de Campo (ECA)", icon: TreePine },
  { value: "provincia", label: "Província", icon: MapPin },
];

/**
 * Lê o CSV Bulk Payment (MSISDN;Telefone;;;Valor;Comentário, com cabeçalho).
 * Só separa as colunas: a validação e a associação ao agricultor são feitas
 * pela API.
 */
function parseCsvContent(text: string): BatchFileRow[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const delim = lines[0].includes(";") ? ";" : ",";

  return lines.slice(1).map((line) => {
    const cols = line.split(delim).map((c) => c.trim());
    return { phone: cols[1] || "", amount: cols[4] || "", comment: cols[5] || "" };
  });
}

/** Só para mostrar o resumo; o valor enviado é interpretado pela API. */
const displayAmount = (raw: string) => {
  const v = raw.replace(/\s/g, "");
  const n = v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(v) ? v.replace(/\./g, "") : v;
  return parseFloat(n) || 0;
};

const BatchDistributionDialog = () => {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope | "">("");
  const [selectedProvinceId, setSelectedProvinceId] = useState("");
  const [selectedEcaId, setSelectedEcaId] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [excludedFarmers, setExcludedFarmers] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  // File upload state
  const [inputMode, setInputMode] = useState<InputMode>("manual");
  const [csvRows, setCsvRows] = useState<BatchFileRow[]>([]);
  const [validationResults, setValidationResults] = useState<BatchRowResult[] | null>(null);
  const [validating, setValidating] = useState(false);
  const [fileName, setFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const queryClient = useQueryClient();

  // Províncias com as suas ECAs (/provinces).
  const { data: provinces = [] } = useQuery({
    queryKey: ["provinces_with_ecas"],
    queryFn: () => lookupsApi.provinces(),
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });

  const ecaList = useMemo(
    () => provinces
      .flatMap((p) => (p.ecas ?? []).map((e) => ({ id: e.id, name: e.name, province: p.name })))
      .sort((a, b) => a.name.localeCompare(b.name, "pt")),
    [provinces],
  );

  const scopeReady = (scope === "eca" && !!selectedEcaId) || (scope === "provincia" && !!selectedProvinceId);

  const scopeLabel = scope === "eca"
    ? ecaList.find((e) => e.id === selectedEcaId)?.name ?? ""
    : provinces.find((p) => p.id === selectedProvinceId)?.name ?? "";

  const scopePayload: BatchPayload = scope === "eca" ? { eca_id: selectedEcaId } : { province_id: selectedProvinceId };

  // Agricultores elegíveis do âmbito (visíveis e Aprovado/Ativo/Validado): a API decide.
  const { data: preview, isFetching: loadingFarmers } = useQuery({
    queryKey: ["incentive_batch_farmers", scope, selectedEcaId, selectedProvinceId],
    queryFn: () => incentivesApi.previewBatch(scopePayload),
    enabled: open && scopeReady,
  });
  const matchingFarmers = preview?.farmers ?? [];

  const selectedFarmers = matchingFarmers.filter((f) => !excludedFarmers.has(f.id));

  const canSubmitManual = selectedFarmers.length > 0 && !!formAmount && scopeReady && !submitting;

  const resetForm = () => {
    setScope("");
    setSelectedProvinceId("");
    setSelectedEcaId("");
    setFormAmount("");
    setExcludedFarmers(new Set());
    setInputMode("manual");
    setCsvRows([]);
    setValidationResults(null);
    setFileName("");
  };

  // --- File handling ---
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setValidationResults(null);

    const reader = new FileReader();
    reader.onload = (ev) => setCsvRows(parseCsvContent(ev.target?.result as string));
    reader.readAsText(file);
    // Reset file input so same file can be re-selected
    e.target.value = "";
  };

  const validateRows = async () => {
    setValidating(true);
    try {
      const result = await incentivesApi.previewBatch({ ...scopePayload, rows: csvRows });
      setValidationResults(result.rows ?? []);
    } catch (err) {
      toast({ title: "Erro ao validar o ficheiro", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setValidating(false);
    }
  };

  const validRows = validationResults?.filter((r) => r.valid) || [];
  const invalidRows = validationResults?.filter((r) => !r.valid) || [];

  /** Uma só chamada: a API cria tudo numa transação e devolve as linhas que ficaram de fora. */
  const submitBatch = async (payload: BatchPayload, scopeDescription: string) => {
    setSubmitting(true);
    try {
      const result = await incentivesApi.createBatch(payload);
      queryClient.invalidateQueries({ queryKey: ["farmer_incentives"] });
      // O valor recebido e o saldo do agricultor mudam com o incentivo.
      queryClient.invalidateQueries({ queryKey: FARMERS_KEY });
      const total = result.total_amount.toLocaleString("pt-AO");
      if (result.skipped.length === 0) {
        toast({ title: "Distribuição concluída", description: `${result.created} incentivos registados ${scopeDescription} (${total} Kz).` });
      } else {
        toast({
          title: "Distribuição concluída com linhas ignoradas",
          description: `${result.created} registados (${total} Kz); ${result.skipped.length} linhas com erros ficaram de fora.`,
          variant: "destructive",
        });
      }
      setOpen(false);
      resetForm();
    } catch (err) {
      toast({ title: "Erro na distribuição", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  /** Directo: sem pré-visualização; a API valida na mesma e ignora as linhas inválidas. */
  const handleFileSubmit = () => {
    if (csvRows.length === 0) {
      toast({ title: "Sem registos", description: "O ficheiro não tem linhas para processar.", variant: "destructive" });
      return;
    }
    void submitBatch({ ...scopePayload, rows: csvRows }, "via ficheiro");
  };

  const handleManualSubmit = () => {
    if (!canSubmitManual) return;
    void submitBatch(
      { ...scopePayload, amount: formAmount, exclude_farmer_ids: Array.from(excludedFarmers) },
      `para ${scopeLabel}`,
    );
  };

  const toggleFarmer = (id: string) => {
    setExcludedFarmers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const parsedAmount = displayAmount(formAmount);

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Layers className="h-4 w-4" />Distribuir em Lote
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Distribuição em Lote
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2 flex-1 overflow-y-auto pr-1">
          {/* Scope selection */}
          <div className="space-y-2">
            <Label>Âmbito da distribuição</Label>
            <Select value={scope} onValueChange={(v: Scope) => {
              setScope(v);
              setSelectedProvinceId("");
              setSelectedEcaId("");
              setExcludedFarmers(new Set());
              setCsvRows([]);
              setValidationResults(null);
              setFileName("");
            }}>
              <SelectTrigger><SelectValue placeholder="Selecionar âmbito..." /></SelectTrigger>
              <SelectContent>
                {SCOPE_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    <span className="flex items-center gap-2">
                      <s.icon className="h-4 w-4" />{s.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Scope-specific selectors */}
          {scope === "eca" && (
            <div className="space-y-2">
              <Label>Escola de Campo *</Label>
              <Select value={selectedEcaId} onValueChange={(v) => { setSelectedEcaId(v); setExcludedFarmers(new Set()); setCsvRows([]); setValidationResults(null); }}>
                <SelectTrigger><SelectValue placeholder="Selecionar ECA..." /></SelectTrigger>
                <SelectContent>
                  {ecaList.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.name} <span className="text-muted-foreground">· {e.province}</span></SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {scope === "provincia" && (
            <div className="space-y-2">
              <Label>Província *</Label>
              <Select value={selectedProvinceId} onValueChange={(v) => {
                setSelectedProvinceId(v);
                setExcludedFarmers(new Set());
                setCsvRows([]);
                setValidationResults(null);
              }}>
                <SelectTrigger><SelectValue placeholder="Selecionar província..." /></SelectTrigger>
                <SelectContent>
                  {provinces.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Input mode toggle - appears after scope is ready */}
          {scopeReady && (
            <div className="space-y-2">
              <Label>Modo de entrada</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={inputMode === "manual" ? "default" : "outline"}
                  onClick={() => { setInputMode("manual"); setCsvRows([]); setValidationResults(null); setFileName(""); }}
                  className="flex-1 gap-2"
                >
                  <Users className="h-4 w-4" />Manual
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inputMode === "file" ? "default" : "outline"}
                  onClick={() => setInputMode("file")}
                  className="flex-1 gap-2"
                >
                  <Upload className="h-4 w-4" />Carregar Ficheiro
                </Button>
              </div>
            </div>
          )}

          {/* FILE MODE */}
          {scopeReady && inputMode === "file" && (
            <>

              {/* File upload area */}
              <div className="space-y-2">
                <Label>Ficheiro CSV (formato Bulk Payment) *</Label>
                <div
                  className="border-2 border-dashed border-border rounded-lg p-4 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  {fileName ? (
                    <div className="flex items-center justify-center gap-2 text-sm">
                      <FileCheck className="h-5 w-5 text-primary" />
                      <span className="font-medium">{fileName}</span>
                      <Badge variant="secondary">{csvRows.length} registos</Badge>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">Clique para selecionar ficheiro CSV</p>
                      <p className="text-xs text-muted-foreground">Formato: MSISDN;Telefone;;;Valor;Comentário</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Preview of loaded rows */}
              {csvRows.length > 0 && !validationResults && (
                <div className="space-y-2">
                  <Label>Pré-visualização ({csvRows.length} linhas)</Label>
                  <ScrollArea className="h-40 rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">Telefone</TableHead>
                          <TableHead className="text-xs">Valor</TableHead>
                          <TableHead className="text-xs">Comentário</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {csvRows.map((r, i) => (
                          <TableRow key={i}>
                            <TableCell className="text-xs font-mono">{r.phone}</TableCell>
                            <TableCell className="text-xs">{r.amount} Kz</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{r.comment}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollArea>

                  {/* Action buttons */}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1 gap-2"
                      onClick={validateRows}
                      disabled={validating || submitting}
                    >
                      {validating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck className="h-4 w-4" />}
                      {validating ? "A validar..." : "Validar"}
                    </Button>
                    <Button
                      type="button"
                      className="flex-1 gap-2"
                      onClick={handleFileSubmit}
                      disabled={submitting}
                    >
                      <Upload className="h-4 w-4" />
                      Carregar Directo
                    </Button>
                  </div>
                </div>
              )}

              {/* Validation results */}
              {validationResults && (
                <div className="space-y-3">
                  {/* Summary */}
                  <div className="flex gap-3">
                    <div className="flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      <span className="font-medium text-success">{validRows.length} válidos</span>
                    </div>
                    {invalidRows.length > 0 && (
                      <div className="flex items-center gap-1.5 text-sm">
                        <XCircle className="h-4 w-4 text-destructive" />
                        <span className="font-medium text-destructive">{invalidRows.length} com erros</span>
                      </div>
                    )}
                  </div>

                  <ScrollArea className="h-48 rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs w-8">#</TableHead>
                          <TableHead className="text-xs">Telefone</TableHead>
                          <TableHead className="text-xs">Agricultor</TableHead>
                          <TableHead className="text-xs">Valor</TableHead>
                          <TableHead className="text-xs">Estado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {validationResults.map((r) => (
                          <TableRow key={r.index} className={r.valid ? "" : "bg-destructive/5"}>
                            <TableCell className="text-xs">{r.index + 1}</TableCell>
                            <TableCell className="text-xs font-mono">{r.phone}</TableCell>
                            <TableCell className="text-xs">
                              {r.farmer ? (
                                <span className="text-foreground">{r.farmer.full_name}</span>
                              ) : (
                                <span className="text-muted-foreground italic">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">{r.amount !== null ? r.amount.toLocaleString("pt-AO") : r.raw_amount} Kz</TableCell>
                            <TableCell className="text-xs">
                              {r.valid ? (
                                <Badge variant="secondary" className="text-[10px] bg-success/10 text-success">OK</Badge>
                              ) : (
                                <span className="text-destructive text-[10px]">{r.errors.join(", ")}</span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollArea>

                  {validRows.length > 0 && (
                    <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 flex items-center justify-between">
                      <div className="text-sm">
                        <p className="font-medium">Pronto para distribuir</p>
                        <p className="text-muted-foreground text-xs mt-0.5">
                          {validRows.length} registos válidos
                        </p>
                      </div>
                      <Badge variant="secondary" className="text-base px-3">
                        {validRows.reduce((s, r) => s + (r.amount ?? 0), 0).toLocaleString("pt-AO")} Kz
                      </Badge>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* MANUAL MODE */}
          {scopeReady && inputMode === "manual" && matchingFarmers.length > 0 && (
            <>
              <div className="space-y-2">
                  <Label>Valor por agricultor (Kz) *</Label>
                  <Input placeholder="0.00" value={formAmount} onChange={(e) => setFormAmount(e.target.value)} />
                </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Agricultores ({selectedFarmers.length} de {matchingFarmers.length})</Label>
                  {excludedFarmers.size > 0 && (
                    <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setExcludedFarmers(new Set())}>
                      Selecionar todos
                    </Button>
                  )}
                </div>
                <ScrollArea className="h-40 rounded-md border border-border">
                  <div className="p-2 space-y-1">
                    {matchingFarmers.map((f) => (
                      <label key={f.id} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted/50 cursor-pointer text-sm">
                        <Checkbox
                          checked={!excludedFarmers.has(f.id)}
                          onCheckedChange={() => toggleFarmer(f.id)}
                        />
                        <span className="font-medium truncate">{f.full_name}</span>
                        <span className="text-xs text-muted-foreground ml-auto flex-shrink-0">{f.code}</span>
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              </div>

              {parsedAmount > 0 && selectedFarmers.length > 0 && (
                <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 flex items-center justify-between">
                  <div className="text-sm">
                    <p className="font-medium">Resumo da distribuição</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                      {selectedFarmers.length} agricultores × {formAmount} Kz
                    </p>
                  </div>
                  <Badge variant="secondary" className="text-base px-3">
                    {(selectedFarmers.length * parsedAmount).toLocaleString("pt-AO")} Kz
                  </Badge>
                </div>
              )}
            </>
          )}

          {scopeReady && inputMode === "manual" && loadingFarmers && matchingFarmers.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> A carregar agricultores...
            </div>
          )}

          {scopeReady && inputMode === "manual" && !loadingFarmers && matchingFarmers.length === 0 && (
            <div className="text-center py-6 text-muted-foreground text-sm">
              Nenhum agricultor aprovado encontrado para esta seleção.
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button variant="outline" onClick={() => { setOpen(false); resetForm(); }}>
            Cancelar
          </Button>
          {inputMode === "manual" ? (
            <Button onClick={handleManualSubmit} disabled={!canSubmitManual}>
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {`Distribuir para ${selectedFarmers.length} agricultores`}
            </Button>
          ) : (
            validationResults && validRows.length > 0 && (
              <Button onClick={handleFileSubmit} disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {`Distribuir ${validRows.length} válidos`}
              </Button>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BatchDistributionDialog;
