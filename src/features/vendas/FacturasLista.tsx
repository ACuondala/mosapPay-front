import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileDown, FileMinus, FileText, Loader2, RefreshCw, Search, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LoadingState } from "@/components/ui/loading-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { formatKz } from "@/lib/numberFormat";
import { backofficeVendasApi, type FacturaDto, type FacturaResumoDto, vendasApi } from "./api";
import { FacturaDialog } from "./FacturaDialog";
import { FiltroFornecedor } from "./FiltroFornecedor";

const PAGE_SIZE = 20;
const anoActual = new Date().getFullYear();
const ANOS = Array.from({ length: anoActual - 2024 + 1 }, (_, i) => String(anoActual - i));

const TIPOS = [
  { value: "all", label: "Todos os tipos" },
  { value: "FR", label: "FR — Factura/Recibo" },
  { value: "FT", label: "FT — Factura" },
  { value: "NC", label: "NC — Nota de Crédito" },
  { value: "RC", label: "RC — Recibo" },
  { value: "RG", label: "RG — Outros Recibos" },
];

const AGT: Record<string, { rotulo: string; classe: string }> = {
  pendente: { rotulo: "Por enviar", classe: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  enviado: { rotulo: "Enviado", classe: "bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200" },
  aceite: { rotulo: "Aceite", classe: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" },
  rejeitado: { rotulo: "Rejeitado", classe: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" },
};

type Filtros = { search?: string; tipo?: string; ano?: number; trimestre?: number; supplier_id?: string };

/**
 * Documentos fiscais, filtrados e somados na API.
 * - portal: os da empresa (o vendedor só vê os das suas vendas);
 * - backoffice: de todas as empresas, só consulta (sincroniza com payments.manage).
 * Cada linha sincroniza com a AGT; no portal, o fornecedor emite a NC de uma FT/FR.
 */
export function FacturasLista({ modo, tipoInicial = "all" }: { modo: "portal" | "backoffice"; tipoInicial?: string }) {
  const backoffice = modo === "backoffice";
  const fonte = backoffice ? backofficeVendasApi : vendasApi;
  const [fornecedor, setFornecedor] = useState("all");
  // ?search= vem dos links da listagem de vendas: mostra os documentos dessa venda, de qualquer ano.
  const [searchParams] = useSearchParams();
  const pesquisaInicial = searchParams.get("search") ?? "";
  const [search, setSearch] = useState(pesquisaInicial);
  const [tipo, setTipo] = useState(tipoInicial);
  const [ano, setAno] = useState(pesquisaInicial ? "all" : String(anoActual));
  const [trimestre, setTrimestre] = useState("all");
  const [page, setPage] = useState(1);
  const [aAbrir, setAAbrir] = useState<string | null>(null);
  const [aExportar, setAExportar] = useState(false);
  const [factura, setFactura] = useState<FacturaDto | null>(null);
  const [aSincronizar, setASincronizar] = useState(false);
  const { hasPermission, hasRole } = useAuth();
  // Backoffice (excepção ao "só consulta"): com payments.manage. Portal: só a conta do fornecedor.
  const podeSincronizar = backoffice ? hasPermission("payments.manage") : hasRole("fornecedor");
  // Nota de crédito: só a conta do fornecedor (o emitente), no portal.
  const podeCreditar = !backoffice && hasRole("fornecedor");
  const [aSincronizarId, setASincronizarId] = useState<string | null>(null);
  const [aCreditar, setACreditar] = useState<FacturaResumoDto | null>(null);
  const [motivo, setMotivo] = useState("");
  const [aEmitirNc, setAEmitirNc] = useState(false);
  const debSearch = useDebouncedValue(search, 350);

  useEffect(() => setPage(1), [debSearch, tipo, ano, trimestre, fornecedor]);

  const filtros: Filtros = {
    search: debSearch.trim() || undefined,
    tipo: tipo === "all" ? undefined : tipo,
    ano: ano === "all" ? undefined : Number(ano),
    trimestre: ano !== "all" && trimestre !== "all" ? Number(trimestre) : undefined,
    supplier_id: backoffice && fornecedor !== "all" ? fornecedor : undefined,
  };
  const { data: pagina, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["facturas", modo, filtros, page],
    queryFn: () => fonte.facturas({ ...filtros, page, per_page: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const docs = pagina?.data ?? [];
  const total = pagina?.meta.total ?? 0;
  const totalPages = pagina?.meta.last_page ?? 1;
  const resumo = pagina?.summary;

  const abrir = async (id: string) => {
    setAAbrir(id);
    try {
      setFactura(await fonte.documento(id));
    } catch (e) {
      toast.error("Não foi possível abrir o documento", { description: (e as Error).message });
    } finally {
      setAAbrir(null);
    }
  };

  /** Exporta todas as páginas do filtro actual. */
  const exportarCsv = async () => {
    setAExportar(true);
    try {
      const linhas: FacturaResumoDto[] = [];
      for (let p = 1; ; p++) {
        const r = await fonte.facturas({ ...filtros, page: p, per_page: 100 });
        linhas.push(...r.data);
        if (p >= r.meta.last_page) break;
      }
      if (linhas.length === 0) {
        toast.error("Sem documentos para exportar");
        return;
      }
      const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
      const cabecalho = ["Documento", "Tipo", "Estado", "Data", "Fornecedor", "NIF fornecedor", "Venda", "Cliente", "NIF", "Líquido", "IVA", "Total", "AGT", "Referência", "Creditado por"];
      const corpo = linhas.map((d) =>
        [
          d.document_no,
          d.document_type,
          d.document_status === "A" ? "Anulado" : "Normal",
          d.document_date,
          d.supplier?.name ?? "",
          d.supplier?.nif ?? "",
          d.sale_code,
          d.customer.name,
          d.customer.tax_id,
          d.subtotal.toFixed(2),
          d.vat_amount.toFixed(2),
          d.total.toFixed(2),
          d.agt_status ?? "",
          d.referencia ?? "",
          d.nota_credito ?? "",
        ]
          .map(esc)
          .join(";"),
      );
      const blob = new Blob(["﻿" + [cabecalho.map(esc).join(";"), ...corpo].join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `documentos_fiscais_${ano === "all" ? "todos" : ano}${filtros.trimestre ? `_T${filtros.trimestre}` : ""}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${linhas.length} documento(s) exportado(s)`);
    } catch (e) {
      toast.error("Não foi possível exportar", { description: (e as Error).message });
    } finally {
      setAExportar(false);
    }
  };

  const sincronizarTudo = async () => {
    setASincronizar(true);
    try {
      const r = backoffice
        ? await backofficeVendasApi.sincronizarFacturas(filtros.supplier_id)
        : await vendasApi.sincronizarFacturas();
      const partes = [
        `${r.enviadas} enviada(s)`,
        `${r.aceites} aceite(s)`,
        r.rejeitadas ? `${r.rejeitadas} rejeitada(s)` : "",
        r.em_processamento ? `${r.em_processamento} ainda em processamento na AGT` : "",
        r.por_enviar ? `${r.por_enviar} por enviar (volte a sincronizar)` : "",
      ].filter(Boolean);
      (r.rejeitadas ? toast.warning : toast.success)("Sincronização com a AGT concluída", { description: partes.join(" · ") });
      await refetch();
    } catch (e) {
      toast.error("Não foi possível sincronizar com a AGT", { description: (e as Error).message });
    } finally {
      setASincronizar(false);
    }
  };

  const sincronizarDocumento = async () => {
    if (!factura) return;
    try {
      const actual = await fonte.sincronizarFactura(factura.id);
      setFactura(actual);
      toast.success(`Estado na AGT: ${AGT[actual.agt_status ?? ""]?.rotulo ?? actual.agt_status ?? "—"}`);
      await refetch();
    } catch (e) {
      toast.error("Não foi possível sincronizar o documento", { description: (e as Error).message });
    }
  };

  /** Sincroniza um documento da lista com a AGT (envia se pendente e consulta o estado). */
  const sincronizarLinha = async (d: FacturaResumoDto) => {
    setASincronizarId(d.id);
    try {
      const actual = await fonte.sincronizarFactura(d.id);
      const estado = AGT[actual.agt_status ?? ""]?.rotulo ?? actual.agt_status ?? "—";
      (actual.agt_status === "rejeitado" ? toast.warning : toast.success)(`${d.document_no}: ${estado}`, {
        description: actual.agt_error ?? undefined,
      });
      await refetch();
    } catch (e) {
      toast.error(`Não foi possível sincronizar ${d.document_no}`, { description: (e as Error).message });
    } finally {
      setASincronizarId(null);
    }
  };

  const emitirNotaCredito = async () => {
    if (!aCreditar) return;
    setAEmitirNc(true);
    try {
      const nc = await vendasApi.emitirNotaCredito(aCreditar.id, motivo.trim());
      toast.success(`Nota de crédito ${nc.document_no} emitida`, {
        description: `Referente a ${aCreditar.document_no}. Stock reposto e valor devolvido ao saldo do produtor.`,
      });
      setACreditar(null);
      setMotivo("");
      await refetch();
      setFactura(nc);
    } catch (e) {
      toast.error("Não foi possível emitir a nota de crédito", { description: (e as Error).message });
    } finally {
      setAEmitirNc(false);
    }
  };

  const filtrado = !!(debSearch || tipo !== "all" || trimestre !== "all" || fornecedor !== "all");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Nº, venda ou cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
            aria-label="Pesquisar documentos"
          />
        </div>
        {backoffice && <FiltroFornecedor value={fornecedor} onChange={setFornecedor} />}
        <Select value={tipo} onValueChange={setTipo}>
          <SelectTrigger className="w-52" aria-label="Tipo de documento">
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
        <Select value={ano} onValueChange={setAno}>
          <SelectTrigger className="w-32" aria-label="Ano fiscal">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os anos</SelectItem>
            {ANOS.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={trimestre} onValueChange={setTrimestre} disabled={ano === "all"}>
          <SelectTrigger className="w-40" aria-label="Trimestre">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Ano completo</SelectItem>
            {[1, 2, 3, 4].map((t) => (
              <SelectItem key={t} value={String(t)}>
                {t}.º trimestre
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtrado && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 text-muted-foreground"
            onClick={() => {
              setSearch("");
              setTipo("all");
              setTrimestre("all");
              setFornecedor("all");
            }}
          >
            <X className="h-3.5 w-3.5" /> Limpar filtros
          </Button>
        )}
        {podeSincronizar && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={sincronizarTudo} disabled={aSincronizar}>
            {aSincronizar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Sincronizar com a AGT
          </Button>
        )}
        <Button variant="outline" size="sm" className={podeSincronizar ? "" : "ml-auto"} onClick={exportarCsv} disabled={aExportar}>
          {aExportar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
          Exportar CSV
        </Button>
      </div>

      {resumo && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { rotulo: "Documentos", valor: resumo.documentos.toLocaleString("pt-AO") },
            { rotulo: "Valor líquido", valor: formatKz(resumo.liquido) },
            { rotulo: "IVA", valor: formatKz(resumo.iva) },
            { rotulo: "Total", valor: formatKz(resumo.total) },
          ].map((k) => (
            <Card key={k.rotulo}>
              <CardContent className="p-3">
                <dt className="text-xs text-muted-foreground">{k.rotulo}</dt>
                <dd className="text-lg font-semibold tabular-nums">{k.valor}</dd>
              </CardContent>
            </Card>
          ))}
        </dl>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4">
              <LoadingState rows={6} />
            </div>
          ) : isError ? (
            <div className="p-4">
              <ErrorState onRetry={() => refetch()} description={(error as Error)?.message} />
            </div>
          ) : docs.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={FileText}
                title={filtrado ? "Nenhum documento corresponde aos filtros" : "Nenhum documento neste período"}
                description="As Facturas/Recibo são emitidas quando uma venda do POS fica totalmente paga."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Documento</TableHead>
                    <TableHead>Data</TableHead>
                    {backoffice && <TableHead>Fornecedor</TableHead>}
                    <TableHead>Venda</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead className="text-right">Líquido</TableHead>
                    <TableHead className="text-right">IVA</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>AGT</TableHead>
                    {(podeSincronizar || podeCreditar) && <TableHead className="text-right">Acções</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docs.map((d) => {
                    const agt = AGT[d.agt_status ?? ""];
                    return (
                      <TableRow key={d.id} className="cursor-pointer" onClick={() => abrir(d.id)}>
                        <TableCell className="font-mono text-sm">
                          {aAbrir === d.id && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}
                          {d.document_no}
                          <span className="block font-sans text-xs text-muted-foreground">
                            {d.document_title}
                            {d.document_status === "A" && <span className="ml-1 text-destructive">· anulado</span>}
                          </span>
                          {d.referencia && (
                            <span className="block font-sans text-xs">
                              Ref.: <span className="font-mono">{d.referencia}</span>
                            </span>
                          )}
                          {d.nota_credito && (
                            <span className="block font-sans text-xs text-destructive">
                              Creditado pela <span className="font-mono">{d.nota_credito}</span>
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">{d.document_date}</TableCell>
                        {backoffice && (
                          <TableCell className="text-sm">
                            {d.supplier?.name ?? "—"}
                            {d.supplier?.nif && <span className="block text-xs text-muted-foreground">NIF {d.supplier.nif}</span>}
                          </TableCell>
                        )}
                        <TableCell className="font-mono text-xs">{d.sale_code}</TableCell>
                        <TableCell>
                          {d.customer.name}
                          <span className="block text-xs text-muted-foreground">NIF {d.customer.tax_id}</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatKz(d.subtotal)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatKz(d.vat_amount)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{formatKz(d.total)}</TableCell>
                        <TableCell>
                          {agt ? (
                            <Badge variant="secondary" className={agt.classe} title={d.agt_error ?? undefined}>
                              {agt.rotulo}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        {(podeSincronizar || podeCreditar) && (
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-end gap-1">
                              {podeSincronizar && d.agt_status !== "aceite" && d.agt_status !== "rejeitado" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => sincronizarLinha(d)}
                                  disabled={aSincronizarId === d.id}
                                  aria-label={`Sincronizar ${d.document_no} com a AGT`}
                                  title="Sincronizar com a AGT"
                                >
                                  {aSincronizarId === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                                </Button>
                              )}
                              {podeCreditar &&
                                (d.document_type === "FT" || d.document_type === "FR") &&
                                d.document_status === "N" &&
                                !d.nota_credito && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setMotivo("");
                                      setACreditar(d);
                                    }}
                                    aria-label={`Criar nota de crédito de ${d.document_no}`}
                                  >
                                    <FileMinus className="mr-1 h-4 w-4" /> NC
                                  </Button>
                                )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <p className="text-xs text-muted-foreground">
                {total.toLocaleString("pt-AO")} documentos • Página {page}/{totalPages}
                {isFetching && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
              </p>
              <div className="flex gap-1">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Página anterior">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label="Página seguinte"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={aCreditar !== null} onOpenChange={(o) => !o && !aEmitirNc && setACreditar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nota de crédito de {aCreditar?.document_no}</DialogTitle>
            <DialogDescription>
              Credita o documento todo ({aCreditar ? formatKz(aCreditar.total) : ""}). Os produtos voltam ao stock, o valor pago volta
              ao saldo de incentivo do produtor e a venda {aCreditar?.sale_code} fica cancelada. Não pode ser desfeito.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motivo-nc">Motivo</Label>
            <Textarea
              id="motivo-nc"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={255}
              placeholder="Ex.: produto devolvido com defeito"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setACreditar(null)} disabled={aEmitirNc}>
              Voltar
            </Button>
            <Button variant="destructive" onClick={emitirNotaCredito} disabled={aEmitirNc || motivo.trim().length < 5}>
              {aEmitirNc && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Emitir nota de crédito
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FacturaDialog
        factura={factura}
        onClose={() => setFactura(null)}
        onSincronizar={podeSincronizar ? sincronizarDocumento : undefined}
      />
    </div>
  );
}
