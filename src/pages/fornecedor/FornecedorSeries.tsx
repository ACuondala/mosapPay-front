import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import {
  type PortalInvoiceSeries,
  supplierPortalApi,
} from "@/integrations/api/supplierPortal";

const TIPOS: { value: PortalInvoiceSeries["document_type"]; label: string }[] =
  [
    { value: "FR", label: "FR — Factura/Recibo (vendas no POS)" },
    { value: "FT", label: "FT — Factura" },
    { value: "NC", label: "NC — Nota de Crédito" },
    { value: "RC", label: "RC — Recibo" },
    { value: "RG", label: "RG — Outros Recibos" },
  ];

const anoActual = new Date().getFullYear();

const formVazio = {
  document_type: "FR" as PortalInvoiceSeries["document_type"],
  fiscal_year: anoActual,
  establishment: "SEDE",
};

/**
 * Séries de facturação da empresa. O código da série e o intervalo de números
 * são pedidos à AGT pela API (ex.: FR6126S7785N); a numeração é só desta empresa.
 */
const FornecedorSeries = () => {
  const [series, setSeries] = useState<PortalInvoiceSeries[]>([]);
  const [aCarregar, setACarregar] = useState(true);
  const [aGravar, setAGravar] = useState(false);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [form, setForm] = useState(formVazio);
  const [erros, setErros] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    setACarregar(true);
    try {
      setSeries(await supplierPortalApi.invoiceSeries());
    } catch (e) {
      toast.error("Erro ao carregar séries", {
        description: getErrorMessage(e),
      });
    } finally {
      setACarregar(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const gravar = async (e: React.FormEvent) => {
    e.preventDefault();
    setAGravar(true);
    setErros({});
    try {
      const s = await supplierPortalApi.createInvoiceSeries({
        document_type: form.document_type,
        fiscal_year: form.fiscal_year,
        establishment: form.establishment.trim().toUpperCase(),
      });
      toast.success(`Série ${s.series} atribuída pela AGT`);
      setMostrarForm(false);
      setForm({
        ...formVazio,
        establishment: s.establishment || formVazio.establishment,
      });
      carregar();
    } catch (err) {
      setErros(getFieldErrors(err));
      toast.error("Não foi possível registar a série", {
        description: getErrorMessage(err),
      });
    } finally {
      setAGravar(false);
    }
  };

  const fechar = async (s: PortalInvoiceSeries) => {
    if (
      !window.confirm(
        `Fechar a série ${s.series}? Deixa de ser usada para novos documentos.`,
      )
    )
      return;
    try {
      await supplierPortalApi.closeInvoiceSeries(s.id);
      toast.success(`Série ${s.series} fechada`);
      carregar();
    } catch (err) {
      toast.error("Não foi possível fechar a série", {
        description: getErrorMessage(err),
      });
    }
  };

  const temFrActiva = series.some(
    (s) =>
      s.document_type === "FR" &&
      s.status === "ativa" &&
      s.fiscal_year === anoActual,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Séries de Facturação"
        description="Séries atribuídas pela AGT para numerar os seus documentos fiscais"
        icon={FileText}
      />

      {!aCarregar && !temFrActiva && (
        <p className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
          Sem uma série FR activa para {anoActual} não é possível vender no POS.
          Peça uma série FR em «Nova série».
        </p>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">As suas séries</CardTitle>
              <CardDescription>
                Uma série por tipo de documento e ano fiscal
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={carregar}
                disabled={aCarregar}
                aria-label="Actualizar"
              >
                <RefreshCw
                  className={`h-4 w-4 ${aCarregar ? "animate-spin" : ""}`}
                />
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (!mostrarForm)
                    setForm({
                      ...formVazio,
                      establishment:
                        series[0]?.establishment || formVazio.establishment,
                    });
                  setErros({});
                  setMostrarForm((v) => !v);
                }}
                variant={mostrarForm ? "outline" : "default"}
              >
                <Plus className="mr-1 h-4 w-4" />
                {mostrarForm ? "Cancelar" : "Nova série"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {mostrarForm && (
            <form
              onSubmit={gravar}
              className="space-y-4 rounded-lg border bg-secondary/20 p-4"
            >
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Tipo de documento *</Label>
                  <Select
                    value={form.document_type}
                    onValueChange={(v) =>
                      setForm((f) => ({
                        ...f,
                        document_type:
                          v as PortalInvoiceSeries["document_type"],
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIPOS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {erros.document_type && (
                    <p className="text-xs text-destructive">
                      {erros.document_type}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fiscal_year">Ano fiscal *</Label>
                  <Input
                    id="fiscal_year"
                    type="number"
                    min={2024}
                    max={2100}
                    value={form.fiscal_year}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        fiscal_year: parseInt(e.target.value) || anoActual,
                      }))
                    }
                  />
                  {erros.fiscal_year && (
                    <p className="text-xs text-destructive">
                      {erros.fiscal_year}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="establishment">Estabelecimento *</Label>
                  <Input
                    id="establishment"
                    placeholder="SEDE"
                    value={form.establishment}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        establishment: e.target.value.toUpperCase(),
                      }))
                    }
                    maxLength={200}
                    required
                  />
                  {erros.establishment && (
                    <p className="text-xs text-destructive">
                      {erros.establishment}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                O código da série e o intervalo de números são atribuídos pela
                AGT.
              </p>
              <Button
                type="submit"
                disabled={aGravar || !form.establishment.trim()}
                className="w-full"
              >
                {aGravar ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-2 h-4 w-4" />
                )}
                {aGravar ? "A pedir à AGT..." : "Pedir série à AGT"}
              </Button>
            </form>
          )}

          {aCarregar ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="mr-2 h-6 w-6 animate-spin" /> A carregar
              séries...
            </div>
          ) : series.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              <FileText className="mx-auto mb-2 h-10 w-10 opacity-40" />
              <p className="text-sm">Nenhuma série registada.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Tipo</th>
                    <th className="px-3 py-2 font-medium">Código AGT</th>
                    <th className="px-3 py-2 font-medium">Ano</th>
                    <th className="px-3 py-2 font-medium">Estab.</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Docs emitidos
                    </th>
                    <th className="px-3 py-2 font-medium">Intervalo</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {series.map((s) => (
                    <tr key={s.id} className="border-b border-border/50">
                      <td className="px-3 py-2 font-mono font-semibold">
                        {s.document_type}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {s.series}
                      </td>
                      <td className="px-3 py-2">{s.fiscal_year}</td>
                      <td className="px-3 py-2">{s.establishment}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {s.counter}
                      </td>
                      <td className="px-3 py-2 text-xs tabular-nums text-muted-foreground">
                        {s.first_number || s.last_number
                          ? `${s.first_number ?? 1}–${s.last_number ?? "∞"}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {s.status === "ativa" ? (
                          <Badge className="gap-1 border-success/30 bg-success/20 text-success">
                            <CheckCircle2 className="h-3 w-3" /> Activa
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" /> Fechada
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {s.status === "ativa" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => fechar(s)}
                          >
                            Fechar
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="rounded-lg bg-secondary/30 p-3 text-xs text-muted-foreground">
            <strong>Nota:</strong> as vendas do POS emitem uma Factura/Recibo
            (FR) quando ficam totalmente pagas, com a série FR activa do ano. A
            numeração é só da sua empresa.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default FornecedorSeries;
