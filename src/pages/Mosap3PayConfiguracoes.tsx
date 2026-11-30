import { useState, useEffect, useCallback } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  FileText,
  Plus,
  RefreshCw,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import {
  invoiceSeriesApi,
  getErrorMessage,
  ApiError,
  fetchAllApiPages,
  type InvoiceSeries,
} from "@/integrations/api/client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SERIES_TYPES = [
  { value: "FT", label: "FT — Factura" },
  { value: "FR", label: "FR — Factura/Recibo" },
  { value: "NC", label: "NC — Nota de Crédito" },
  { value: "ND", label: "ND — Nota de Débito" },
  { value: "TV", label: "TV — Talão de Venda" },
  { value: "FA", label: "FA — Factura de Adiantamento" },
  { value: "RC", label: "RC — Recibo Emitido" },
  { value: "RG", label: "RG — Recibo Geral" },
  { value: "FG", label: "FG — Factura Global" },
  { value: "GF", label: "GF — Factura Genérica" },
  { value: "AC", label: "AC — Aviso de Cobrança" },
  { value: "AR", label: "AR — Aviso de Cobrança/Recibo" },
];

const currentYear = new Date().getFullYear();

const defaultForm = {
  series: "",
  establishment_number: "001",
  fiscal_year: currentYear,
  series_contingency_indicator: "N" as "N" | "C",
};

export function Mosap3PayConfiguracoes() {
  const [seriesList, setSeriesList] = useState<InvoiceSeries[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(defaultForm);

  // Nomes dos fornecedores para a coluna "Fornecedor" da listagem — o
  // endpoint /invoice-series só devolve supplier_id, sem o nome.
  const supplierName = (id: string | null) => {
    if (!id) return "MOSAP3 (Sede)";
    return suppliers.find((s) => s.id === id)?.name ?? "—";
  };

  const fetchSeries = useCallback(async () => {
    setIsLoading(true);
    try {
      const [result, supplierRows] = await Promise.all([
        invoiceSeriesApi.list(),
        fetchAllApiPages<{ id: string; name: string }>("/supplier", {
          order_by: "name",
          order_dir: "asc",
        }),
      ]);
      setSeriesList(result);
      setSuppliers(supplierRows);
    } catch {
      toast.error("Erro ao carregar séries");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeries();
  }, [fetchSeries]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.series) {
      toast.error("Seleccione o tipo de série");
      return;
    }
    if (!form.establishment_number.trim()) {
      toast.error("Indique o número do estabelecimento");
      return;
    }

    setIsSubmitting(true);
    try {
      await invoiceSeriesApi.create({
        series: form.series,
        establishment_number: form.establishment_number.trim(),
        fiscal_year: form.fiscal_year,
        series_contingency_indicator: form.series_contingency_indicator,
      });

      toast.success(`Série ${form.series} solicitada à AGT com sucesso!`);
      setShowForm(false);
      setForm(defaultForm);
      fetchSeries();
    } catch (err) {
      const data = err instanceof ApiError ? (err.body as any) : undefined;
      if (err instanceof ApiError && err.status === 409) {
        toast.warning("Série já registada na AGT", {
          description: `Código: ${data?.agt_series_code ?? "—"}`,
        });
        fetchSeries();
      } else {
        const agtErrors: string[] = data?.agt_errors
          ? Array.isArray(data.agt_errors)
            ? data.agt_errors.map((e: any) => e.errorDescription ?? String(e))
            : [JSON.stringify(data.agt_errors)]
          : [];
        toast.error("Erro ao solicitar série", {
          description: agtErrors.length
            ? agtErrors.join(" | ")
            : getErrorMessage(err),
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">
          Configurações
        </h1>
        <p className="text-sm text-muted-foreground">
          Configurações dos dados fiscais
        </p>
      </div>
      <Card className="shadow-card lg:col-span-2">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                Séries de Facturação Electrónica (AGT)
              </CardTitle>
              <CardDescription>
                Solicite e consulte as séries registadas na AGT para emissão de
                documentos fiscais
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={fetchSeries}
                disabled={isLoading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
                />
              </Button>
              <Button
                size="sm"
                onClick={() => setShowForm((v) => !v)}
                variant={showForm ? "outline" : "default"}
              >
                <Plus className="h-4 w-4 mr-1" />
                {showForm ? "Cancelar" : "Nova Série"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Form */}
          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="p-4 border rounded-lg space-y-4 bg-secondary/20"
            >
              <h4 className="font-medium text-sm">
                Solicitar Nova Série à AGT
              </h4>

              <div className="grid gap-4 md:grid-cols-2">
                {/* Tipo de documento */}
                <div className="space-y-2">
                  <Label>Tipo de Documento *</Label>
                  <Select
                    value={form.series}
                    onValueChange={(v) => setForm((f) => ({ ...f, series: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccione o tipo..." />
                    </SelectTrigger>
                    <SelectContent>
                      {SERIES_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Número do estabelecimento */}
                <div className="space-y-2">
                  <Label htmlFor="establishment_number">
                    Nº Estabelecimento *
                    <span className="text-xs text-muted-foreground ml-1">
                      (ex: 001, 10)
                    </span>
                  </Label>
                  <Input
                    id="establishment_number"
                    value={form.establishment_number}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        establishment_number: e.target.value,
                      }))
                    }
                    placeholder="001"
                  />
                </div>

                {/* Ano fiscal */}
                <div className="space-y-2">
                  <Label htmlFor="fiscal_year">Ano Fiscal *</Label>
                  <Input
                    id="fiscal_year"
                    type="number"
                    min={2020}
                    max={2099}
                    value={form.fiscal_year}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        fiscal_year: parseInt(e.target.value) || currentYear,
                      }))
                    }
                  />
                </div>

                {/* Indicador de contingência */}
                <div className="space-y-2">
                  <Label>Indicador de Contingência</Label>
                  <Select
                    value={form.series_contingency_indicator}
                    onValueChange={(v: "N" | "C") =>
                      setForm((f) => ({
                        ...f,
                        series_contingency_indicator: v,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="N">N — Normal</SelectItem>
                      <SelectItem value="C">C — Contingência</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />A solicitar
                    à AGT...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-2" />
                    Solicitar Série à AGT
                  </>
                )}
              </Button>
            </form>
          )}

          {/* Series List */}
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin mr-2" />A carregar
              séries...
            </div>
          ) : seriesList.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <FileText className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Nenhuma série registada.</p>
              <p className="text-xs mt-1">
                Clique em "Nova Série" para solicitar à AGT.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Tipo
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Fornecedor
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Estab.
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Ano
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Código AGT
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Docs emitidos
                    </th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {seriesList.map((s) => (
                    <tr
                      key={s.id}
                      className="border-b border-border/50 hover:bg-secondary/20 transition-colors"
                    >
                      <td className="py-2 px-3 font-mono font-semibold">
                        {s.series}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={
                            s.supplier_id
                              ? undefined
                              : "text-muted-foreground italic"
                          }
                        >
                          {supplierName(s.supplier_id)}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono">{s.establishment}</td>
                      <td className="py-2 px-3">{s.fiscal_year}</td>
                      <td className="py-2 px-3 font-mono text-xs">
                        {s.agt_series_code ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">{s.counter}</td>
                      <td className="py-2 px-3">
                        {s.registered_agt ? (
                          <Badge className="bg-success/20 text-success border-success/30 gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Registada
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/10 text-amber-600 border-amber-400/30 gap-1"
                          >
                            <Clock className="h-3 w-3" />
                            Pendente
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Info note */}
          <p className="text-xs text-muted-foreground bg-secondary/30 rounded-lg p-3">
            <strong>Nota:</strong> Após solicitar uma série, a AGT devolve um{" "}
            <em>seriesCode</em> que é guardado localmente e utilizado
            automaticamente na numeração dos documentos fiscais. Cada série é
            única por tipo de documento + ano fiscal + estabelecimento.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default Mosap3PayConfiguracoes;
