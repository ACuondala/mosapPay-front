import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, LayoutDashboard, Monitor, Package, PackageX, Store, Users, Wallet,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { usePortal } from "@/components/fornecedor/portalContext";
import { PORTAL_KEY } from "@/components/fornecedores/catalogSource";
import { supplierPortalApi } from "@/integrations/api/supplierPortal";
import { cn } from "@/lib/utils";

const num = (v: number, digits = 0) => v.toLocaleString("pt-AO", { maximumFractionDigits: digits });
const qty = (v: number) => num(v, 3);
const kz = (v: number) => `${num(v, 2)} Kz`;

/**
 * Painel do portal do fornecedor. Todos os números vêm da API
 * (GET /supplier-portal/dashboard), só da empresa da conta.
 */
const FornecedorDashboard = () => {
  const { supplier, isSeller } = usePortal();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [...PORTAL_KEY, "dashboard"],
    queryFn: () => supplierPortalApi.dashboard(),
  });

  const name = data?.supplier.name ?? supplier?.name ?? "";

  return (
    <div className="space-y-6">
      <PageHeader title={name ? `Olá, ${name}` : "Painel"} description="Resumo do seu catálogo, stock e rede de venda" icon={LayoutDashboard} />

      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i}><CardContent className="pt-6"><Skeleton className="h-12 w-full" /></CardContent></Card>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi icon={Package} label="Produtos no catálogo" value={num(data.products.total)} hint={`${num(data.products.available)} disponíveis`} />
            <Kpi icon={Wallet} label="Valor em stock" value={kz(data.products.stock_value)} hint="stock × preço" />
            <Kpi icon={AlertTriangle} label="Stock no mínimo" value={num(data.products.low_stock)} tone={data.products.low_stock > 0 ? "warning" : undefined} />
            <Kpi icon={PackageX} label="Sem stock" value={num(data.products.out_of_stock)} tone={data.products.out_of_stock > 0 ? "destructive" : undefined} />
            <Kpi icon={Store} label="Lojas" value={num(data.network.stores.total)} hint={`${num(data.network.stores.active)} ativas`} />
            <Kpi icon={Monitor} label="Terminais POS" value={num(data.network.pos.total)} hint={`${num(data.network.pos.active)} ativos`} />
            <Kpi icon={Users} label="Vendedores" value={num(data.network.sellers.total)} hint={`${num(data.network.sellers.active)} ativos`} />
            <Kpi
              icon={Boxes}
              label={`Movimentos (${data.movements.days} dias)`}
              value={num(data.movements.total)}
              hint={`+${qty(data.movements.quantity_in)} / −${qty(data.movements.quantity_out)} unidades`}
            />
          </div>

          {data.products.total === 0 ? (
            <Card className="border-info/40 bg-info/5">
              <CardContent className="pt-6">
                <EmptyState
                  icon={Package}
                  title="Catálogo ainda vazio"
                  description="Os produtos disponíveis são definidos pela composição oficial dos PATECs. Importe a sua lista a partir de um PATEC para começar a gerir stock."
                  action={isSeller ? undefined : { label: "Ir para o Catálogo", onClick: () => { window.location.href = "/fornecedor/catalogo"; } }}
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              <Card>
                <CardHeader><CardTitle className="text-sm">Produtos por categoria</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {data.products.by_category.map((c) => (
                    <div key={c.name} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span>{c.name}</span>
                        <span className="tabular-nums text-muted-foreground">{num(c.total)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(c.total / data.products.total) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-sm">Produtos a repor</CardTitle>
                  <Button variant="ghost" size="sm" asChild><Link to="/fornecedor/catalogo">Ver catálogo</Link></Button>
                </CardHeader>
                <CardContent>
                  {data.attention.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Todos os produtos estão acima do stock mínimo.</p>
                  ) : (
                    <div className="divide-y">
                      {data.attention.map((p) => (
                        <div key={p.id} className="flex items-center justify-between py-2 text-sm">
                          <span className="truncate pr-2">{p.name}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs text-muted-foreground tabular-nums">mín. {qty(p.min_stock)} {p.unit}</span>
                            <Badge variant={p.stock <= 0 ? "destructive" : "outline"} className="tabular-nums">
                              {p.stock <= 0 ? "Sem stock" : `${qty(p.stock)} ${p.unit}`}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          <Card>
            <CardHeader><CardTitle className="text-sm">Últimos movimentos de stock</CardTitle></CardHeader>
            <CardContent>
              {data.recent_movements.length === 0 ? (
                <EmptyState icon={Boxes} title="Sem movimentos" description="As entradas, saídas e acertos de stock aparecerão aqui." />
              ) : (
                <div className="space-y-2">
                  {data.recent_movements.map((m) => {
                    const up = m.change >= 0;
                    const Icon = up ? ArrowUpRight : ArrowDownRight;
                    return (
                      <div key={m.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/30">
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className={cn("h-4 w-4 shrink-0", up ? "text-success" : "text-destructive")} aria-hidden />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{m.product ?? "—"}</p>
                            <p className="text-xs text-muted-foreground">
                              {m.type_label}
                              {m.user ? ` • ${m.user}` : ""}
                              {m.created_at ? ` • ${new Date(m.created_at).toLocaleString("pt-AO", { dateStyle: "short", timeStyle: "short" })}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={cn("text-sm font-bold tabular-nums", up ? "text-success" : "text-destructive")}>
                            {up ? "+" : "−"}{qty(Math.abs(m.change))} {m.unit}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">fica {qty(m.stock_after)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

const Kpi = ({ icon: Icon, label, value, hint, tone }: {
  icon: React.ElementType;
  label: string;
  value: string;
  hint?: string;
  tone?: "warning" | "destructive";
}) => (
  <Card>
    <CardContent className="pt-6">
      <div className="flex items-center gap-3">
        <div className={cn(
          "h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0",
          tone === "warning" ? "text-warning" : tone === "destructive" ? "text-destructive" : "text-primary",
        )}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold tabular-nums truncate">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
          {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        </div>
      </div>
    </CardContent>
  </Card>
);

export default FornecedorDashboard;
