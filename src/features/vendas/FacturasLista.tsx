import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileDown, FileText, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
 * - backoffice: de todas as empresas, só consulta.
 */
export function FacturasLista({ modo, tipoInicial = "all" }: { modo: "portal" | "backoffice"; tipoInicial?: string }) {
  const backoffice = modo === "backoffice";
  const fonte = backoffice ? backofficeVendasApi : vendasApi;
  const [fornecedor, setFornecedor] = useState("all");
  const [search, setSearch] = useState("");
  const [tipo, setTipo] = useState(tipoInicial);
  const [ano, setAno] = useState(String(anoActual));
  const [trimestre, setTrimestre] = useState("all");
  const [page, setPage] = useState(1);
  const [aAbrir, setAAbrir] = useState<string | null>(null);
  const [aExportar, setAExportar] = useState(false);
  const [factura, setFactura] = useState<FacturaDto | null>(null);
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
      const cabecalho = ["Documento", "Tipo", "Estado", "Data", "Fornecedor", "NIF fornecedor", "Venda", "Cliente", "NIF", "Líquido", "IVA", "Total", "AGT"];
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
        <Button variant="outline" size="sm" className="ml-auto" onClick={exportarCsv} disabled={aExportar}>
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

      <FacturaDialog factura={factura} onClose={() => setFactura(null)} />
    </div>
  );
}
