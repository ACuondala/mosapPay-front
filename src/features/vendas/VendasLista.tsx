import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText, Loader2, Search, ShoppingCart, X } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState } from "@/components/ui/loading-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { formatKz } from "@/lib/numberFormat";
import { backofficeVendasApi, type FacturaDto, type FornecedorRef, type VendaDto, vendasApi } from "./api";
import { EstadoVendaBadge } from "./EstadoVendaBadge";
import { FacturaDialog } from "./FacturaDialog";
import { FiltroFornecedor } from "./FiltroFornecedor";

const PAGE_SIZE = 20;

const ESTADOS = [
  { value: "all", label: "Todos os estados" },
  { value: "pendente", label: "Pendente" },
  { value: "parcial", label: "Pago parcialmente" },
  { value: "pago", label: "Pago" },
  { value: "expirada", label: "Expirada" },
  { value: "cancelada", label: "Cancelada" },
];

const data = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-AO", { dateStyle: "short", timeStyle: "short" }) : "—");

/**
 * Histórico de vendas do POS, filtrado e somado na API.
 * - portal: só a empresa (o vendedor só vê as suas);
 * - backoffice: todas as empresas, só consulta.
 */
export function VendasLista({ modo }: { modo: "portal" | "backoffice" }) {
  const backoffice = modo === "backoffice";
  const fonte = backoffice ? backofficeVendasApi : vendasApi;
  const [fornecedor, setFornecedor] = useState("all");
  const [search, setSearch] = useState("");
  const [estado, setEstado] = useState("all");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [page, setPage] = useState(1);
  const [detalhe, setDetalhe] = useState<(VendaDto & { fornecedor?: FornecedorRef }) | null>(null);
  const [aAbrir, setAAbrir] = useState<string | null>(null);
  const [factura, setFactura] = useState<FacturaDto | null>(null);
  const debSearch = useDebouncedValue(search, 350);

  useEffect(() => setPage(1), [debSearch, estado, de, ate, fornecedor]);

  const params = {
    page,
    per_page: PAGE_SIZE,
    search: debSearch.trim() || undefined,
    estado: estado === "all" ? undefined : estado,
    de: de || undefined,
    ate: ate || undefined,
    supplier_id: backoffice && fornecedor !== "all" ? fornecedor : undefined,
  };
  const { data: pagina, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["vendas", modo, params],
    queryFn: () => fonte.listar(params),
    placeholderData: keepPreviousData,
  });

  const vendas = pagina?.data ?? [];
  const total = pagina?.meta.total ?? 0;
  const totalPages = pagina?.meta.last_page ?? 1;
  const resumo = pagina?.summary;

  const abrir = async (id: string) => {
    setAAbrir(id);
    try {
      setDetalhe(await fonte.obter(id));
    } catch (e) {
      toast.error("Não foi possível abrir a venda", { description: (e as Error).message });
    } finally {
      setAAbrir(null);
    }
  };

  const verFactura = async (facturaId: string) => {
    try {
      setFactura(await fonte.documento(facturaId));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const filtrado = !!(debSearch || estado !== "all" || de || ate || fornecedor !== "all");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Código ou produtor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
            aria-label="Pesquisar vendas"
          />
        </div>
        {backoffice && <FiltroFornecedor value={fornecedor} onChange={setFornecedor} />}
        <Select value={estado} onValueChange={setEstado}>
          <SelectTrigger className="w-48" aria-label="Estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ESTADOS.map((e) => (
              <SelectItem key={e.value} value={e.value}>
                {e.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="space-y-1">
          <Label htmlFor="vendas-de" className="text-xs text-muted-foreground">
            De
          </Label>
          <Input id="vendas-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} className="w-40" max={ate || undefined} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="vendas-ate" className="text-xs text-muted-foreground">
            Até
          </Label>
          <Input id="vendas-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="w-40" min={de || undefined} />
        </div>
        {filtrado && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 text-muted-foreground"
            onClick={() => {
              setSearch("");
              setEstado("all");
              setDe("");
              setAte("");
              setFornecedor("all");
            }}
          >
            <X className="h-3.5 w-3.5" /> Limpar filtros
          </Button>
        )}
      </div>

      {resumo && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { rotulo: "Vendas", valor: resumo.vendas.toLocaleString("pt-AO") },
            { rotulo: "Em aberto", valor: resumo.em_aberto.toLocaleString("pt-AO") },
            { rotulo: "Valor vendido", valor: formatKz(resumo.total) },
            { rotulo: "Recebido", valor: formatKz(resumo.pago) },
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
          ) : vendas.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={ShoppingCart}
                title={filtrado ? "Nenhuma venda corresponde aos filtros" : "Nenhuma venda registada"}
                description={filtrado ? "Experimente outros filtros." : "As vendas feitas no POS aparecerão aqui."}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    {backoffice && <TableHead>Fornecedor</TableHead>}
                    <TableHead>Produtor</TableHead>
                    <TableHead>Vendedor / POS</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Pago</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vendas.map((v) => (
                    <TableRow key={v.id} className="cursor-pointer" onClick={() => abrir(v.id)}>
                      <TableCell className="font-mono text-sm">
                        {aAbrir === v.id && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}
                        {v.codigo}
                      </TableCell>
                      {backoffice && (
                        <TableCell className="text-sm">
                          {v.fornecedor?.nome ?? "—"}
                          {v.fornecedor?.nif && <span className="block text-xs text-muted-foreground">NIF {v.fornecedor.nif}</span>}
                        </TableCell>
                      )}
                      <TableCell>
                        {v.produtor.nome}
                        <span className="block text-xs text-muted-foreground">{v.produtor.codigo}</span>
                      </TableCell>
                      <TableCell className="text-sm">
                        {v.vendedor ?? <span className="text-muted-foreground">Conta da empresa</span>}
                        {v.pos && <span className="block text-xs text-muted-foreground">{v.pos}</span>}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatKz(v.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatKz(v.pago)}
                        <span className="block text-xs text-muted-foreground">{v.parcelas_pagas} parcela(s)</span>
                      </TableCell>
                      <TableCell>
                        <EstadoVendaBadge estado={v.estado} />
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {v.factura ? (
                          // Abre a listagem de facturas filtrada pela venda (FT/FR, recibos e NC).
                          <Link
                            to={`${backoffice ? "/mosap3pay/facturas" : "/fornecedor/facturas"}?search=${encodeURIComponent(v.codigo)}`}
                            className="text-primary underline-offset-2 hover:underline"
                            onClick={(e) => e.stopPropagation()}
                            title={`Ver os documentos da venda ${v.codigo}`}
                          >
                            {v.factura.numero}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{data(v.criada_em)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <p className="text-xs text-muted-foreground">
                {total.toLocaleString("pt-AO")} vendas • Página {page}/{totalPages}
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

      <Dialog open={detalhe !== null} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-lg">
          {detalhe && (
            <div className="space-y-4 text-sm">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  Venda {detalhe.codigo} <EstadoVendaBadge estado={detalhe.estado} />
                </DialogTitle>
                <DialogDescription>
                  {detalhe.fornecedor?.nome && `${detalhe.fornecedor.nome} · `}
                  {detalhe.produtor.nome} ({detalhe.produtor.codigo}) · {data(detalhe.criada_em)}
                </DialogDescription>
              </DialogHeader>

              <table className="w-full text-xs tabular-nums">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className="py-1">Produto</th>
                    <th className="text-right">Qtd.</th>
                    <th className="text-right">Preço</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {detalhe.itens.map((i) => (
                    <tr key={i.produto_id} className="border-b last:border-0">
                      <td className="py-1">{i.nome}</td>
                      <td className="text-right">
                        {i.quantidade} {i.unidade}
                      </td>
                      <td className="text-right">{formatKz(i.preco_unitario)}</td>
                      <td className="text-right">{formatKz(i.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <dl className="grid grid-cols-3 gap-2 tabular-nums">
                <div>
                  <dt className="text-xs text-muted-foreground">Total</dt>
                  <dd className="font-semibold">{formatKz(detalhe.total)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Pago</dt>
                  <dd className="font-semibold">{formatKz(detalhe.pago)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Em dívida</dt>
                  <dd className="font-semibold">{formatKz(detalhe.em_divida)}</dd>
                </div>
              </dl>

              {detalhe.pagamentos.length > 0 && (
                <div>
                  <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Parcelas</h4>
                  <ul className="divide-y rounded-md border text-xs">
                    {detalhe.pagamentos.map((p) => (
                      <li key={p.referencia} className="flex justify-between gap-2 px-3 py-2">
                        <span className="tabular-nums">
                          {p.numero_parcela}.ª · {formatKz(p.valor)}
                          <span className="block font-mono text-muted-foreground">{p.transaccao_unitel ?? p.referencia}</span>
                        </span>
                        <span className="text-right">
                          {p.estado}
                          {p.estorno && <span className="block text-amber-700">estorno {p.estorno}</span>}
                          {p.mensagem && <span className="block text-muted-foreground">{p.mensagem}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {detalhe.motivo_cancelamento && <p className="text-muted-foreground">Motivo do cancelamento: {detalhe.motivo_cancelamento}</p>}

              {detalhe.factura.id && detalhe.factura.numero && (
                <Button variant="outline" className="w-full" onClick={() => verFactura(detalhe.factura.id!)}>
                  <FileText className="mr-2 h-4 w-4" /> Ver factura {detalhe.factura.numero}
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <FacturaDialog factura={factura} onClose={() => setFactura(null)} />
    </div>
  );
}
