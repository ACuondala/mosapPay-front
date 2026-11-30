import { useEffect, useRef, useState } from "react";
import { FileUp, Upload, AlertTriangle, CheckCircle2, Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/integrations/api/client";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface ImportBatch {
  id: string;
  file_name: string;
  status: "pending" | "processing" | "completed" | "failed";
  total_rows: number;
  processed_rows: number;
  success_count: number;
  failed_count: number;
  errors: { row?: number; message: string }[] | null;
}

const POLL_INTERVAL_MS = 1500;

// A importação em si (parsing, validação, criação dos produtores) corre
// inteiramente no backend via Laravel Excel — ficheiros de 15 mil+ linhas
// deixaram de caber num parsing client-side + POSTs em lote. Este diálogo
// só envia o ficheiro em bruto e acompanha o progresso por polling.
const BulkImportDialog = () => {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryClient = useQueryClient();

  const stopPolling = () => {
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => stopPolling, []);

  const reset = () => {
    stopPolling();
    setFile(null);
    setBatch(null);
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const poll = (batchId: string) => {
    pollRef.current = setTimeout(async () => {
      try {
        const res = await api.get<{ data: ImportBatch }>(`/farmer/import-file/${batchId}`);
        setBatch(res.data);
        if (res.data.status === "completed" || res.data.status === "failed") {
          if (res.data.status === "completed" && res.data.success_count > 0) {
            queryClient.invalidateQueries({ queryKey: ["farmers_list"] });
            toast.success(`${res.data.success_count} agricultores importados com sucesso`);
          } else if (res.data.status === "failed") {
            toast.error("A importação falhou. Verifique o ficheiro e tente novamente.");
          }
          return;
        }
        poll(batchId);
      } catch {
        toast.error("Erro ao consultar o progresso da importação");
      }
    }, POLL_INTERVAL_MS);
  };

  const handleImport = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await api.post<{ data: ImportBatch }>("/farmer/import-file", formData);
      setBatch(res.data);
      setUploading(false);
      if (res.data.status !== "completed") {
        poll(res.data.id);
      }
    } catch (e: any) {
      setUploading(false);
      toast.error("Erro ao enviar o ficheiro: " + (e.message || "tente novamente"));
    }
  };

  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Nome Completo", "BI", "Telefone", "Província", "Município", "Escola de Campo", "Género", "Data Nascimento", "PATEC"],
      ["João Manuel Silva", "000123456LA789", "923456789", "Benguela", "Lobito", "EC Lobito", "Masculino", "1985-03-15", 1],
    ]);
    ws["!cols"] = [{ wch: 25 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 8 }];
    XLSX.utils.book_append_sheet(wb, ws, "Agricultores");
    XLSX.writeFile(wb, "modelo_agricultores.xlsx");
  };

  const busy = uploading || (batch !== null && batch.status !== "completed" && batch.status !== "failed");
  const progressPct = batch && batch.total_rows > 0 ? Math.round((batch.processed_rows / batch.total_rows) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <FileUp className="h-4 w-4" />
          <span className="hidden sm:inline">Importar Excel</span>
          <span className="sm:hidden">Importar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" />
            Importação em Massa
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          <div className="flex items-center justify-between rounded-lg border border-border p-3 bg-muted/30">
            <div className="text-sm">
              <p className="font-medium">Modelo Excel</p>
              <p className="text-muted-foreground text-xs">Descarregue o modelo com as colunas corretas</p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={downloadTemplate}>
              <Download className="h-3.5 w-3.5" />Descarregar
            </Button>
          </div>

          {!batch && (
            <div
              className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) setFile(f);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setFile(f);
                }}
              />
              <FileUp className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              {file ? (
                <div className="flex items-center justify-center gap-2">
                  <span className="text-sm font-medium">{file.name}</span>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); setFile(null); }}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <>
                  <p className="text-sm font-medium">Arraste o ficheiro ou clique para selecionar</p>
                  <p className="text-xs text-muted-foreground mt-1">Excel (.xlsx, .xls) ou CSV — suporta 15 mil+ linhas</p>
                </>
              )}
            </div>
          )}

          {batch && (
            <div className="space-y-3">
              <p className="text-sm font-medium truncate">{batch.file_name}</p>

              {busy && (
                <div className="space-y-2">
                  <Progress value={progressPct} className="h-2" />
                  <p className="text-xs text-muted-foreground text-center">
                    {batch.total_rows > 0
                      ? `A importar... ${batch.processed_rows}/${batch.total_rows} (${progressPct}%)`
                      : "A preparar importação..."}
                  </p>
                </div>
              )}

              {!busy && (
                <div className="rounded-lg border border-border p-4 text-center space-y-2">
                  {batch.status === "completed" ? (
                    <CheckCircle2 className="h-8 w-8 text-primary mx-auto" />
                  ) : (
                    <AlertTriangle className="h-8 w-8 text-destructive mx-auto" />
                  )}
                  <div className="flex items-center justify-center gap-3">
                    <Badge variant="secondary" className="gap-1">
                      <CheckCircle2 className="h-3 w-3" />{batch.success_count} importados
                    </Badge>
                    {batch.failed_count > 0 && (
                      <Badge variant="destructive" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />{batch.failed_count} com erros
                      </Badge>
                    )}
                  </div>
                  {batch.errors && batch.errors.length > 0 && (
                    <ScrollArea className="h-28 rounded-md border border-border text-left mt-2">
                      <ul className="text-xs p-2 space-y-1">
                        {batch.errors.map((e, i) => (
                          <li key={i} className="text-destructive">
                            {e.row ? `Linha ${e.row}: ` : ""}{e.message}
                          </li>
                        ))}
                      </ul>
                    </ScrollArea>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button variant="outline" onClick={() => { setOpen(false); reset(); }}>
            {batch && !busy ? "Fechar" : "Cancelar"}
          </Button>
          {!batch && (
            <Button onClick={handleImport} disabled={!file || uploading}>
              {uploading ? "A enviar..." : "Importar"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BulkImportDialog;
