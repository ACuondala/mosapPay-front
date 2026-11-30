import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api, fetchAllApiPages } from "@/integrations/api/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Package, Monitor, ShoppingCart, TrendingUp, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerTableApi } from "@/hooks/useServerTableApi";

const RECENT_SALES_PAGE_SIZE = 10;

const FornecedorDashboard = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string; name: string; status: string } }>();
  const [stats, setStats] = useState({ products: 0, pos: 0, sales: 0, revenue: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, posRes, salesRows] = await Promise.all([
        api.get<{ meta: { total: number } }>("/supplier-product", { supplier_id: supplier.id, per_page: 1 }),
        api.get<{ meta: { total: number } }>("/supplier-po", { supplier_id: supplier.id, per_page: 1 }),
        fetchAllApiPages<{ total: number | string }>("/pos-sale", { supplier_id: supplier.id }),
      ]);
      const revenue = salesRows.reduce((s, r) => s + Number(r.total), 0);
      setStats({
        products: prodRes.meta?.total || 0,
        pos: posRes.meta?.total || 0,
        sales: salesRows.length,
        revenue,
      });
    } catch (e: any) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [supplier.id]);

  const cards = [
    { label: "Produtos", value: stats.products, icon: Package, color: "text-primary" },
    { label: "Terminais POS", value: stats.pos, icon: Monitor, color: "text-accent-foreground" },
    { label: "Vendas", value: stats.sales, icon: ShoppingCart, color: "text-secondary-foreground" },
    { label: "Receita Total", value: `${stats.revenue.toLocaleString("pt-AO")} Kz`, icon: TrendingUp, color: "text-primary" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-heading font-bold">Olá, {supplier.name}</h1>
        <p className="text-muted-foreground text-sm">Bem-vindo ao seu portal de gestão</p>
      </div>

      {error ? (
        <ErrorState onRetry={load} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {loading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <Card key={i}><CardContent className="pt-6"><Skeleton className="h-12 w-full" /></CardContent></Card>
                ))
              : cards.map((c) => (
                  <Card key={c.label}>
                    <CardContent className="pt-6">
                      <div className="flex items-center gap-3">
                        <div className={`h-10 w-10 rounded-lg bg-muted flex items-center justify-center ${c.color}`}>
                          <c.icon className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-2xl font-bold">{c.value}</p>
                          <p className="text-xs text-muted-foreground">{c.label}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
          </div>

          {!loading && stats.products === 0 && (
            <Card className="border-info/40 bg-info/5">
              <CardContent className="pt-6">
                <EmptyState
                  icon={Package}
                  title="Catálogo ainda vazio"
                  description="Os produtos disponíveis são definidos pela composição oficial dos PATECs. Importe a sua lista a partir de um PATEC para começar a gerir stock e vendas."
                  action={{ label: "Ir para o Catálogo", onClick: () => { window.location.href = "/fornecedor/catalogo"; } }}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Últimas Vendas</CardTitle>
            </CardHeader>
            <CardContent>
              <RecentSales supplierId={supplier.id} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

const RecentSales = ({ supplierId }: { supplierId: string }) => {
  const [page, setPage] = useState(1);

  const { rows: sales, total, isLoading: loading, isFetching, isError, refetch } = useServerTableApi<any>({
    endpoint: "pos-sale",
    page,
    pageSize: RECENT_SALES_PAGE_SIZE,
    params: { supplier_id: supplierId },
    sort: "created_at:desc",
  });

  const totalPages = Math.max(1, Math.ceil(total / RECENT_SALES_PAGE_SIZE));

  if (loading) return <LoadingState rows={3} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (sales.length === 0) return <EmptyState icon={ShoppingCart} title="Sem vendas recentes" description="As vendas registadas aparecerão aqui." />;

  return (
    <div className="space-y-2">
      {sales.map((s) => (
        <div key={s.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
          <div>
            <p className="text-sm font-medium">{s.farmer_name}</p>
            <p className="text-xs text-muted-foreground">{s.sale_code} • {new Date(s.created_at).toLocaleDateString("pt-AO")}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold">{Number(s.total).toLocaleString("pt-AO")} Kz</p>
            <Badge variant={s.payment_status === "pago" ? "default" : "outline"} className="text-[10px]">{s.payment_status}</Badge>
          </div>
        </div>
      ))}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-muted-foreground">
            Página {page}/{totalPages}
            {isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
          </p>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FornecedorDashboard;
