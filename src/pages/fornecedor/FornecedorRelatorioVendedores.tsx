import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { vendasApi } from "@/features/vendas/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart3, Download, Users, ShoppingCart, Coins, ChevronLeft, ChevronRight } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import PageHeader from "@/components/PageHeader";

const todayISO = () => new Date().toISOString().slice(0, 10);
const daysAgoISO = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

const PAGE_SIZE = 20;

const FornecedorRelatorioVendedores = () => {
  const [from, setFrom] = useState(daysAgoISO(7));
  const [to, setTo] = useState(todayISO());
  const [sellerFilter, setSellerFilter] = useState("");
  const [sellerSearch, setSellerSearch] = useState("");
  const [sellerPage, setSellerPage] = useState(1);
  const [dayPage, setDayPage] = useState(1);

  // A pesquisa pelo nome do vendedor é feita na API (espera 300 ms entre teclas).
  useEffect(() => {
    const t = setTimeout(() => setSellerSearch(sellerFilter.trim()), 300);
    return () => clearTimeout(t);
  }, [sellerFilter]);

  // Totais agregados na API (vendas pendentes, parciais e pagas; dias de Luanda).
  const report = useQuery({
    queryKey: ["supplier-sales-by-seller", from, to, sellerSearch],
    queryFn: () => vendasApi.relatorioVendedores({ de: from, ate: to, vendedor: sellerSearch || undefined }),
    enabled: !!from && !!to && from <= to,
  });

  useEffect(() => { setSellerPage(1); setDayPage(1); }, [report.data]);

  const perSeller = report.data?.por_vendedor ?? [];
  const rows = (report.data?.por_dia ?? []).map((r) => ({ seller: r.vendedor, day: r.dia, count: r.vendas, total: r.total }));
  const totals = {
    count: report.data?.totais.vendas ?? 0,
    amount: report.data?.totais.total ?? 0,
    sellers: report.data?.totais.vendedores ?? 0,
  };
  const loading = report.isLoading;
  const error = report.error;
  const load = () => report.refetch();

  const sellerTotalPages = Math.max(1, Math.ceil(perSeller.length / PAGE_SIZE));
  const pagedPerSeller = perSeller.slice((sellerPage - 1) * PAGE_SIZE, sellerPage * PAGE_SIZE);
  const dayTotalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pagedRows = rows.slice((dayPage - 1) * PAGE_SIZE, dayPage * PAGE_SIZE);

  const exportCSV = () => {
    const header = ["Data", "Vendedor", "Nº Vendas", "Total (Kz)"];
    const lines = rows.map((r) => [r.day, r.seller, r.count, r.total.toFixed(2)].join(","));
    const csv = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vendas_por_vendedor_${from}_a_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmt = (n: number) => n.toLocaleString("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Relatório de Vendas por Vendedor"
        description="Vendas, faturação e turnos de cada vendedor no período escolhido."
        icon={BarChart3}
        actions={
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={rows.length === 0}>
            <Download className="h-4 w-4 mr-2" /> Exportar CSV
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-4 flex flex-wrap gap-3 items-end">
          <div>
            <Label htmlFor="from" className="text-xs">De</Label>
            <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" />
          </div>
          <div>
            <Label htmlFor="to" className="text-xs">Até</Label>
            <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" />
          </div>
          <div>
            <Label htmlFor="seller-filter" className="text-xs">Vendedor</Label>
            <Input id="seller-filter" placeholder="Nome do vendedor..." value={sellerFilter} onChange={(e) => setSellerFilter(e.target.value)} className="w-56" />
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setFrom(todayISO()); setTo(todayISO()); }}>Hoje</Button>
            <Button variant="ghost" size="sm" onClick={() => { setFrom(daysAgoISO(7)); setTo(todayISO()); }}>7 dias</Button>
            <Button variant="ghost" size="sm" onClick={() => { setFrom(daysAgoISO(30)); setTo(todayISO()); }}>30 dias</Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState onRetry={load} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card>
              <CardContent className="pt-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10"><Users className="h-5 w-5 text-primary" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Vendedores activos</p>
                  <p className="text-xl font-bold">{totals.sellers}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10"><ShoppingCart className="h-5 w-5 text-primary" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Total de vendas</p>
                  <p className="text-xl font-bold">{totals.count}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10"><Coins className="h-5 w-5 text-primary" /></div>
                <div>
                  <p className="text-xs text-muted-foreground">Valor total</p>
                  <p className="text-xl font-bold">{fmt(totals.amount)} Kz</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Totais por vendedor</CardTitle></CardHeader>
            <CardContent>
              {perSeller.length === 0 ? (
                <EmptyState icon={Users} title="Sem dados no período" description="Ajuste o filtro de datas." />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Vendedor</TableHead>
                        <TableHead className="text-right">Nº Vendas</TableHead>
                        <TableHead className="text-right">Total (Kz)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedPerSeller.map((r) => (
                        <TableRow key={r.vendedor_id ?? "sem-vendedor"}>
                          <TableCell className="font-medium">{r.vendedor}</TableCell>
                          <TableCell className="text-right">{r.vendas}</TableCell>
                          <TableCell className="text-right font-medium">{fmt(r.total)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              {sellerTotalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t mt-3 text-xs text-muted-foreground">
                  <span>{perSeller.length.toLocaleString("pt-AO")} vendedores • Página {sellerPage}/{sellerTotalPages}</span>
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" disabled={sellerPage <= 1} onClick={() => setSellerPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                    <Button variant="outline" size="sm" disabled={sellerPage >= sellerTotalPages} onClick={() => setSellerPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Detalhe por vendedor e dia</CardTitle></CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <EmptyState icon={BarChart3} title="Sem vendas no período" description="Não há vendas registadas no intervalo seleccionado." />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Vendedor</TableHead>
                        <TableHead className="text-right">Nº Vendas</TableHead>
                        <TableHead className="text-right">Total (Kz)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedRows.map((r) => (
                        <TableRow key={`${r.day}-${r.seller}`}>
                          <TableCell className="text-sm text-muted-foreground">
                            {new Date(`${r.day}T00:00:00`).toLocaleDateString("pt-AO")}
                          </TableCell>
                          <TableCell>{r.seller}</TableCell>
                          <TableCell className="text-right">{r.count}</TableCell>
                          <TableCell className="text-right font-medium">{fmt(r.total)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              {dayTotalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t mt-3 text-xs text-muted-foreground">
                  <span>{rows.length.toLocaleString("pt-AO")} registos • Página {dayPage}/{dayTotalPages}</span>
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" disabled={dayPage <= 1} onClick={() => setDayPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                    <Button variant="outline" size="sm" disabled={dayPage >= dayTotalPages} onClick={() => setDayPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

export default FornecedorRelatorioVendedores;
