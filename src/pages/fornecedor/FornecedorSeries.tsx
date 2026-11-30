import { useState, useEffect, useCallback } from "react";
import { useOutletContext } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileText, Plus, RefreshCw, CheckCircle2, Clock } from "lucide-react";
import { toast } from "sonner";
import { invoiceSeriesApi, getErrorMessage, ApiError, type InvoiceSeries } from "@/integrations/api/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
  fiscal_year: currentYear,
  series_contingency_indicator: "N" as "N" | "C",
};

const FornecedorSeries = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const [seriesList, setSeriesList] = useState<InvoiceSeries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(defaultForm);

  const fetchSeries = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await invoiceSeriesApi.list({ supplier_id: supplier.id });
      setSeriesList(result);
    } catch {
      toast.error("Erro ao carregar séries");
    } finally {
      setIsLoading(false);
    }
  }, [supplier.id]);

  useEffect(() => {
    fetchSeries();
  }, [fetchSeries]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.series) {
      toast.error("Seleccione o tipo de série");
      return;
    }

    setIsSubmitting(true);
    try {
      await invoiceSeriesApi.create({
        series: form.series,
        fiscal_year: form.fiscal_year,
        series_contingency_indicator: form.series_contingency_indicator,
        supplier_id: supplier.id,
      });

      toast.success(`Série ${form.series} solicitada à AGT com sucesso!`);
      setShowForm(false);
      setForm(defaultForm);
      fetchSeries();
    } catch (err) {
      const data = err instanceof ApiError ? (err.body as any) : undefined;
      if (err instanceof ApiError && err.status === 409) {
        toast.warning(data?.message || "Série já registada", {
          description: data?.agt_series_code ? `Código: ${data.agt_series_code}` : undefined,
        });
        fetchSeries();
      } else {
        const agtErrors: string[] = data?.agt_errors
          ? Array.isArray(data.agt_errors)
            ? data.agt_errors.map((e: any) => e.errorDescription ?? String(e))
            : [JSON.stringify(data.agt_errors)]
          : [];
        toast.error("Erro ao solicitar série", {
          description: agtErrors.length ? agtErrors.join(" | ") : getErrorMessage(err),
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-heading font-bold flex items-center gap-2">
          <FileText className="h-5 w-5 text-primary" /> Séries de Facturação
        </h1>
        <p className="text-sm text-muted-foreground">
          Séries próprias para a numeração dos seus documentos fiscais (facturas, notas de crédito, etc.)
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">As suas séries</CardTitle>
              <CardDescription>Solicite e consulte as séries registadas para a sua loja</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={fetchSeries} disabled={isLoading}>
                <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              </Button>
              <Button size="sm" onClick={() => setShowForm((v) => !v)} variant={showForm ? "outline" : "default"}>
                <Plus className="h-4 w-4 mr-1" />
                {showForm ? "Cancelar" : "Nova Série"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {showForm && (
            <form onSubmit={handleSubmit} className="p-4 border rounded-lg space-y-4 bg-secondary/20">
              <h4 className="font-medium text-sm">Solicitar Nova Série</h4>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Tipo de Documento *</Label>
                  <Select value={form.series} onValueChange={(v) => setForm((f) => ({ ...f, series: v }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccione o tipo..." />
                    </SelectTrigger>
                    <SelectContent>
                      {SERIES_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fiscal_year">Ano Fiscal *</Label>
                  <Input
                    id="fiscal_year"
                    type="number"
                    min={2020}
                    max={2099}
                    value={form.fiscal_year}
                    onChange={(e) => setForm((f) => ({ ...f, fiscal_year: parseInt(e.target.value) || currentYear }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Indicador de Contingência</Label>
                  <Select
                    value={form.series_contingency_indicator}
                    onValueChange={(v: "N" | "C") => setForm((f) => ({ ...f, series_contingency_indicator: v }))}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="N">N — Normal</SelectItem>
                      <SelectItem value="C">C — Contingência</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> A solicitar...</>
                ) : (
                  <><Plus className="h-4 w-4 mr-2" /> Solicitar Série</>
                )}
              </Button>
            </form>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin mr-2" /> A carregar séries...
            </div>
          ) : seriesList.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <FileText className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Nenhuma série própria registada.</p>
              <p className="text-xs mt-1">Sem série própria, as suas facturas usam a numeração geral. Clique em "Nova Série" para pedir uma só sua.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="py-2 px-3 font-medium text-muted-foreground">Tipo</th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">Estab.</th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">Ano</th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">Código AGT</th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">Docs emitidos</th>
                    <th className="py-2 px-3 font-medium text-muted-foreground">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {seriesList.map((s) => (
                    <tr key={s.id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                      <td className="py-2 px-3 font-mono font-semibold">{s.series}</td>
                      <td className="py-2 px-3 font-mono">{s.establishment}</td>
                      <td className="py-2 px-3">{s.fiscal_year}</td>
                      <td className="py-2 px-3 font-mono text-xs">
                        {s.agt_series_code ?? <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="py-2 px-3 text-center">{s.counter}</td>
                      <td className="py-2 px-3">
                        {s.registered_agt ? (
                          <Badge className="bg-success/20 text-success border-success/30 gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Registada
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-400/30 gap-1">
                            <Clock className="h-3 w-3" /> Pendente
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-muted-foreground bg-secondary/30 rounded-lg p-3">
            <strong>Nota:</strong> Cada série é sua — a numeração das suas facturas não é partilhada com outros fornecedores. O número de estabelecimento é atribuído automaticamente (é o mesmo para todas as suas séries). Se não pedir nenhuma, as suas vendas continuam a ser facturadas normalmente pela numeração geral.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default FornecedorSeries;
