import { useState, useRef, useCallback } from "react";
import { FileUp, Upload, CheckCircle2, Download, X, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { incentivesApi, type ReceivedImportPreview, type ReceivedImportResult } from "@/integrations/api/incentives";
import { toast } from "sonner";
import * as XLSX from "xlsx";

type FileRow = { phone: string; amount: string };

const COLUMN_MAP: Record<string, keyof FileRow> = {
  telefone: "phone",
  telemóvel: "phone",
  telemovel: "phone",
  phone: "phone",
  contacto: "phone",
  numero: "phone",
  número: "phone",
  msisdn: "phone",
  valor: "amount",
  montante: "amount",
  amount: "amount",
  "valor recebido": "amount",
  "valor atribuído": "amount",
  "valor atribuido": "amount",
  kz: "amount",
};

function formatKz(n: number) {
  return n.toLocaleString("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Importa o ficheiro "valores recebidos" (telefone + valor). O browser só lê o
 * ficheiro: a validação, a associação ao agricultor e a gravação são da API.
 */
export default function ImportValoresRecebidosDialog() {
  const [open, setOpen] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fileRows, setFileRows] = useState<FileRow[]>([]);
  const [preview, setPreview] = useState<ReceivedImportPreview | null>(null);
  const [completed, setCompleted] = useState<ReceivedImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const reset = () => {
    setFileRows([]); setPreview(null); setCompleted(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["telefone", "valor"],
      ["923456789", "50000"],
      ["924111222", "75000,50"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ValoresRecebidos");
    XLSX.writeFile(wb, "template_valores_recebidos.xlsx");
  };

  const onFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true); setCompleted(null); setPreview(null);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });

      const rows: FileRow[] = json.map((r) => {
        const row: FileRow = { phone: "", amount: "" };
        for (const k of Object.keys(r)) {
          const mapped = COLUMN_MAP[k.toLowerCase().trim()];
          if (mapped) row[mapped] = String(r[k] ?? "").trim();
        }
        return row;
      });

      if (rows.length === 0) {
        toast.error("O ficheiro não tem linhas");
        return;
      }

      setFileRows(rows);
      setPreview(await incentivesApi.previewReceivedImport(rows));
    } catch (err) {
      toast.error("Erro ao processar o ficheiro", { description: err instanceof Error ? err.message : undefined });
      reset();
    } finally {
      setParsing(false);
    }
  }, []);

  const onImport = async () => {
    setImporting(true);
    try {
      const result = await incentivesApi.importReceived(fileRows);
      setCompleted(result);
      queryClient.invalidateQueries({ queryKey: ["farmer_incentives"] });
      queryClient.invalidateQueries({ queryKey: ["farmers_list_select"] });
      queryClient.invalidateQueries({ queryKey: ["farmers"] });
      toast.success(`${result.updated} agricultor(es) actualizado(s)`);
    } catch (err) {
      toast.error("Não foi possível importar", { description: err instanceof Error ? err.message : undefined });
    } finally {
      setImporting(false);
    }
  };

  const summary = preview?.summary;
  const newValues = new Map((preview?.farmers ?? []).map((f) => [f.id, f]));

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Phone className="h-4 w-4" />Importar Valores (por telefone)
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <FileUp className="h-5 w-5" />Importar Valores Recebidos
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm space-y-2">
            <p className="font-medium">Como funciona</p>
            <ul className="list-disc list-inside text-muted-foreground space-y-1 text-xs">
              <li>O ficheiro deve ter as colunas <strong>telefone</strong> e <strong>valor</strong>.</li>
              <li>Cada agricultor é procurado pelo telefone (9 dígitos ou 244 + 9).</li>
              <li>O <strong>valor recebido</strong> passa a ser o valor do ficheiro (várias linhas do mesmo telefone somam-se) e o <strong>saldo final</strong> recalcula-se.</li>
            </ul>
            <Button variant="ghost" size="sm" onClick={downloadTemplate} className="gap-2">
              <Download className="h-3 w-3" />Descarregar modelo
            </Button>
          </div>

          {!fileRows.length && !parsing && (
            <div
              className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:bg-muted/30 transition-colors"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
              <p className="text-sm font-medium">Carregar ficheiro Excel ou CSV</p>
              <p className="text-xs text-muted-foreground mt-1">.xlsx, .xls, .csv</p>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={onFile}
              />
            </div>
          )}

          {parsing && (
            <div className="text-center py-6 text-sm text-muted-foreground">A validar o ficheiro…</div>
          )}

          {preview && summary && !completed && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Total linhas</p>
                  <p className="text-lg font-bold">{summary.rows_count}</p>
                </div>
                <div className="rounded-lg border border-success/30 bg-success/5 p-3">
                  <p className="text-xs text-success">Válidas</p>
                  <p className="text-lg font-bold text-success">{summary.valid_count}</p>
                </div>
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-xs text-destructive">Com erros</p>
                  <p className="text-lg font-bold text-destructive">{summary.invalid_count}</p>
                </div>
              </div>

              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                Novo valor recebido total: <strong>{formatKz(summary.total_amount)} Kz</strong> em{" "}
                <strong>{summary.farmers_count}</strong> agricultor(es)
              </div>

              <ScrollArea className="h-64 rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                    <tr>
                      <th className="text-left px-3 py-2">Linha</th>
                      <th className="text-left px-3 py-2">Telefone</th>
                      <th className="text-right px-3 py-2">Valor</th>
                      <th className="text-left px-3 py-2">Agricultor</th>
                      <th className="text-right px-3 py-2">Actual → novo</th>
                      <th className="text-left px-3 py-2">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => {
                      const f = r.farmer ? newValues.get(r.farmer.id) : undefined;
                      return (
                        <tr key={r.index} className="border-t border-border">
                          <td className="px-3 py-1.5 text-muted-foreground">{r.index + 2}</td>
                          <td className="px-3 py-1.5 font-mono">{r.phone || "—"}</td>
                          <td className="px-3 py-1.5 text-right font-medium">
                            {r.amount !== null ? formatKz(r.amount) : r.raw_amount || "—"}
                          </td>
                          <td className="px-3 py-1.5">
                            {r.farmer ? (
                              <span className="text-foreground">
                                {r.farmer.full_name} <span className="text-muted-foreground text-[10px]">({r.farmer.code})</span>
                              </span>
                            ) : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-right whitespace-nowrap">
                            {r.valid && f ? `${formatKz(f.old_received)} → ${formatKz(f.new_received)}` : "—"}
                          </td>
                          <td className="px-3 py-1.5">
                            {r.valid ? (
                              <Badge variant="outline" className="gap-1 text-[10px] border-success/40 text-success">
                                <CheckCircle2 className="h-3 w-3" />OK
                              </Badge>
                            ) : (
                              <Badge variant="destructive" className="gap-1 text-[10px]">
                                <X className="h-3 w-3" />{r.errors.join(", ")}
                              </Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ScrollArea>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={reset} disabled={importing}>Cancelar</Button>
                <Button onClick={onImport} disabled={importing || summary.farmers_count === 0}>
                  {importing ? "A importar…" : `Actualizar ${summary.farmers_count} agricultor(es)`}
                </Button>
              </div>
            </>
          )}

          {completed && (
            <div className="space-y-3">
              <div className="rounded-lg border border-success/30 bg-success/5 p-4 text-center">
                <CheckCircle2 className="h-10 w-10 mx-auto text-success mb-2" />
                <p className="font-medium">Importação concluída</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {completed.updated} agricultor(es) actualizado(s)
                  {completed.skipped.length > 0 ? `, ${completed.skipped.length} linha(s) ignorada(s) por erro` : ""}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={reset}>Importar outro ficheiro</Button>
                <Button onClick={() => setOpen(false)}>Fechar</Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
