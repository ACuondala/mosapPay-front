import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { pt } from "date-fns/locale";
import { AlertTriangle, BarChart3, Boxes, Coins, PackageX } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import StatCard from "@/components/StatCard";
import { formatQty } from "@/components/fornecedores/keys";
import { getErrorMessage } from "@/integrations/api/client";
import {
  ANALYSIS_DAYS, MOVEMENT_LABELS, MOVEMENT_TYPES, stockApi, type AnalysisDays, type MovementType, type StockAnalysis,
} from "@/integrations/api/stock";
import { formatKz } from "@/lib/numberFormat";
import { ALL, STOCK_KEY, orUndefined, useApprovedSuppliers, useProductCategories } from "./options";

const PERIOD_LABELS: Record<AnalysisDays, string> = { 7: "Últimos 7 dias", 30: "Últimos 30 dias", 90: "Últimos 90 dias", 365: "Últimos 12 meses" };

/**
 * Cores das séries (ordem fixa, validadas para daltonismo em claro e escuro).
 * A cor segue o tipo, nunca a posição.
 */
const SERIES: Record<"light" | "dark", Record<MovementType, string>> = {
  light: { entrada: "#257de0", saida: "#f47230", ajuste: "#00b894", venda: "#f2a600" },
  dark: { entrada: "#338ced", saida: "#e76624", ajuste: "#00a888", venda: "#d28e05" },
};

function useColorMode(): "light" | "dark" {
  const read = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");
  const [mode, setMode] = useState<"light" | "dark">(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setMode(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

type Bucket = { label: string; title: string } & Record<MovementType, number>;

/** Até 30 dias, por dia; 90 dias, por semana; 12 meses, por mês. */
function bucketize(timeline: StockAnalysis["timeline"], days: AnalysisDays): Bucket[] {
  const buckets = new Map<string, Bucket>();
  for (const row of timeline) {
    const date = parseISO(row.date);
    const start = days <= 30 ? date : days <= 90 ? startOfWeek(date, { weekStartsOn: 1 }) : startOfMonth(date);
    const key = start.toISOString();
    const bucket = buckets.get(key) ?? {
      label: days <= 90 ? format(start, "dd/MM") : format(start, "MMM", { locale: pt }),
      title: days <= 30 ? format(start, "EEEE, d 'de' MMMM", { locale: pt }) : days <= 90 ? `Semana de ${format(start, "d 'de' MMMM", { locale: pt })}` : format(start, "MMMM yyyy", { locale: pt }),
      entrada: 0, saida: 0, ajuste: 0, venda: 0,
    };
    for (const t of MOVEMENT_TYPES) bucket[t] += row[t];
    buckets.set(key, bucket);
  }
  return [...buckets.values()];
}

function TimelineTooltip({ active, payload, colors }: TooltipProps<number, string> & { colors: Record<MovementType, string> }) {
  if (!active || !payload?.length) return null;
  const bucket = payload[0].payload as Bucket;
  const total = MOVEMENT_TYPES.reduce((sum, t) => sum + bucket[t], 0);
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium capitalize text-foreground">{bucket.title}</p>
      {MOVEMENT_TYPES.map((t) => (
        <p key={t} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors[t] }} />
          <span className="flex-1">{MOVEMENT_LABELS[t]}</span>
          <span className="tabular-nums text-foreground">{bucket[t]}</span>
        </p>
      ))}
      <p className="mt-1 border-t pt-1 text-foreground">Total: <span className="tabular-nums">{total}</span></p>
    </div>
  );
}

/** Lista com uma barra fina por linha (uma só cor: é magnitude). */
function ValueBars({ rows, empty }: { rows: Array<{ key: string; name: string; value: number; detail: string }>; empty: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{r.name}</span>
            <span className="whitespace-nowrap tabular-nums">{formatKz(r.value)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: max > 0 ? `${Math.max((r.value / max) * 100, r.value > 0 ? 2 : 0)}%` : 0 }} />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{r.detail}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Análise do stock das empresas aprovadas: valorização atual e movimentos do
 * período. Os números vêm calculados da API.
 */
export default function StockAnalysisTab() {
  const [supplierId, setSupplierId] = useState(ALL);
  const [categoryId, setCategoryId] = useState(ALL);
  const [days, setDays] = useState<AnalysisDays>(30);
  const mode = useColorMode();
  const colors = SERIES[mode];

  const { data: suppliers = [] } = useApprovedSuppliers();
  const { data: categories = [] } = useProductCategories();

  const filters = { supplier_id: orUndefined(supplierId), product_category_id: orUndefined(categoryId), days };
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [...STOCK_KEY, "analysis", filters],
    queryFn: () => stockApi.analysis(filters),
    placeholderData: (prev) => prev,
  });

  const buckets = useMemo(() => (data ? bucketize(data.timeline, data.days) : []), [data]);
  const totalMovements = data?.movements_by_type.reduce((sum, t) => sum + t.count, 0) ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Select value={supplierId} onValueChange={setSupplierId}>
          <SelectTrigger className="md:w-56" aria-label="Empresa"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as empresas</SelectItem>
            {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger className="md:w-48" aria-label="Categoria"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as categorias</SelectItem>
            {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v) as AnalysisDays)}>
          <SelectTrigger className="md:ml-auto md:w-48" aria-label="Período"><SelectValue /></SelectTrigger>
          <SelectContent>{ANALYSIS_DAYS.map((d) => <SelectItem key={d} value={String(d)}>{PERIOD_LABELS[d]}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-40 w-full rounded-xl" />)}</div>
      ) : isError || !data ? (
        <ErrorState title="Não foi possível carregar a análise" description={getErrorMessage(error)} onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <StatCard title="Valor do stock" value={formatKz(data.inventory.stock_value)} change="stock × preço, sem IVA" icon={Coins} />
            <StatCard title="Produtos" value={String(data.inventory.products)} change={`${data.inventory.suppliers} empresa(s)`} icon={Boxes} />
            <StatCard title="Sem stock" value={String(data.inventory.out_of_stock)} icon={PackageX} />
            <StatCard title="Stock baixo" value={String(data.inventory.low_stock)} change="no mínimo ou abaixo" icon={AlertTriangle} />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Movimentos no período</CardTitle>
              <p className="text-sm text-muted-foreground">
                {totalMovements} movimento(s) · {PERIOD_LABELS[data.days].toLowerCase()}, {data.days <= 30 ? "por dia" : data.days <= 90 ? "por semana" : "por mês"}
              </p>
            </CardHeader>
            <CardContent>
              {/* Legenda com o total de cada tipo: a identidade não fica só na cor. */}
              <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {data.movements_by_type.map((t) => (
                  <li key={t.type} className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-sm" style={{ background: colors[t.type] }} aria-hidden />
                    <span className="text-muted-foreground">{t.label}</span>
                    <span className="font-semibold tabular-nums">{t.count}</span>
                  </li>
                ))}
              </ul>
              {totalMovements === 0 ? (
                <EmptyState icon={BarChart3} title="Sem movimentos no período" description="Escolha um período maior ou outra empresa." size="sm" />
              ) : (
                <div className="h-64" role="img" aria-label="Número de movimentos por tipo ao longo do período">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={buckets} margin={{ top: 4, right: 4, left: -16, bottom: 0 }} barCategoryGap="20%">
                      <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="0" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval="preserveStartEnd" minTickGap={12} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} content={<TimelineTooltip colors={colors} />} />
                      {MOVEMENT_TYPES.map((t, i) => (
                        <Bar
                          key={t}
                          dataKey={t}
                          name={MOVEMENT_LABELS[t]}
                          stackId="m"
                          fill={colors[t]}
                          stroke="hsl(var(--card))"
                          strokeWidth={2}
                          radius={i === MOVEMENT_TYPES.length - 1 ? [4, 4, 0, 0] : 0}
                          maxBarSize={32}
                          isAnimationActive={false}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Valor do stock por empresa</CardTitle></CardHeader>
              <CardContent>
                <ValueBars
                  empty="Sem produtos."
                  rows={data.by_supplier.map((s) => ({
                    key: s.id, name: s.name, value: s.stock_value,
                    detail: `${s.products} produto(s) · ${s.out_of_stock} sem stock · ${s.low_stock} com stock baixo`,
                  }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Valor do stock por categoria</CardTitle></CardHeader>
              <CardContent>
                <ValueBars
                  empty="Sem produtos."
                  rows={data.by_category.map((c) => ({ key: c.id ?? "none", name: c.name, value: c.stock_value, detail: `${c.products} produto(s)` }))}
                />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Produtos mais movimentados</CardTitle></CardHeader>
            <CardContent className="p-0">
              {data.top_products.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">Sem movimentos no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Produto</TableHead>
                        <TableHead>Empresa</TableHead>
                        <TableHead className="text-right">Movimentos</TableHead>
                        <TableHead className="text-right">Entrou</TableHead>
                        <TableHead className="text-right">Saiu</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.top_products.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{p.name}</TableCell>
                          <TableCell className="text-sm">{p.supplier}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.movements}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatQty(p.quantity_in)} {p.unit}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatQty(p.quantity_out)} {p.unit}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
