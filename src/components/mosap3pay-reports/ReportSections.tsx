import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Info, Minus } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  Mosap3PayReport,
  ReportInsight,
  ReportKpi,
  ReportShare,
} from "@/integrations/api/mosap3payReports";
import { fmtChange, fmtValue } from "./exportReport";

/* Paleta categórica em ordem fixa (nunca ciclada por posição de ranking). */
const SERIES = ["hsl(142 45% 32%)", "hsl(213 60% 45%)", "hsl(32 85% 48%)", "hsl(280 35% 50%)"];
const kzShort = (v: number) =>
  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v);

export function ChangeBadge({ change, higherIsBetter = true }: { change: number | null; higherIsBetter?: boolean }) {
  if (change === null) return <span className="text-xs text-muted-foreground">sem comparação</span>;
  const good = change === 0 ? null : change > 0 === higherIsBetter;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone =
    good === null ? "text-muted-foreground" : good ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400";
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${tone}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {fmtChange(change)}
    </span>
  );
}

export function KpiGrid({ kpis, status }: { kpis: ReportKpi[]; status: Mosap3PayReport["sales_status"] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      {kpis.map((k) => (
        <Card key={k.key}>
          <CardContent className="space-y-1 p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-lg font-bold tabular-nums">{fmtValue(k.value, k.format)}</p>
            <ChangeBadge change={k.change_pct} higherIsBetter={k.higher_is_better} />
            {k.key === "sales_count" ? (
              <p className="text-xs text-muted-foreground">
                {fmtValue(status.paid, "int")} pagas • {fmtValue(status.pending, "int")} pendentes
                {status.cancelled > 0 ? ` • ${fmtValue(status.cancelled, "int")} anuladas` : ""}
              </p>
            ) : k.hint ? (
              <p className="text-xs text-muted-foreground">{k.hint}</p>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

const INSIGHT_STYLE: Record<ReportInsight["level"], { icon: typeof Info; cls: string; label: string }> = {
  success: { icon: CheckCircle2, cls: "border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30", label: "Positivo" },
  warning: { icon: AlertTriangle, cls: "border-amber-600/40 bg-amber-50 dark:bg-amber-950/30", label: "Atenção" },
  info: { icon: Info, cls: "border-sky-600/40 bg-sky-50 dark:bg-sky-950/30", label: "Informação" },
};

export function InsightsPanel({ insights }: { insights: ReportInsight[] }) {
  if (!insights.length) return null;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Análise automática</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {insights.map((i, idx) => {
          const s = INSIGHT_STYLE[i.level] ?? INSIGHT_STYLE.info;
          return (
            <div key={idx} className={`flex gap-2 rounded-md border p-3 text-sm ${s.cls}`}>
              <s.icon className="mt-0.5 h-4 w-4 shrink-0" aria-label={s.label} />
              <div>
                <p className="font-medium">{i.title}</p>
                <p className="text-muted-foreground">{i.text}</p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ShareList({ title, rows }: { title: string; rows: ReportShare[] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">Sem dados no período.</p>}
        {rows.map((r) => (
          <div key={r.key} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span>{r.label}</span>
              <span className="tabular-nums text-muted-foreground">
                {fmtValue(r.total, "kz")} • {fmtValue(r.share_pct, "pct")}
              </span>
            </div>
            <Progress value={r.share_pct} className="h-2" aria-label={`${r.label}: ${fmtValue(r.share_pct, "pct")}`} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function OverviewTab({ report }: { report: Mosap3PayReport }) {
  const hasPrevious = report.timeline.some((t) => t.previous_revenue !== null);
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Evolução da receita{report.compare_period ? ` vs ${report.compare_period.label}` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={report.timeline} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis tickFormatter={kzShort} tickLine={false} axisLine={false} fontSize={12} width={48} />
              <Tooltip formatter={(v: number) => fmtValue(v, "kz")} />
              <Legend />
              <Area type="monotone" dataKey="revenue" name="Receita" stroke={SERIES[0]} fill={SERIES[0]} fillOpacity={0.15} strokeWidth={2} />
              {hasPrevious && (
                <Line type="monotone" dataKey="previous_revenue" name="Período anterior" stroke={SERIES[1]} strokeDasharray="5 4" strokeWidth={2} dot={false} />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Notas de crédito e IVA</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.timeline} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickFormatter={kzShort} tickLine={false} axisLine={false} fontSize={11} width={44} />
                <Tooltip formatter={(v: number) => fmtValue(v, "kz")} />
                <Legend />
                <Bar dataKey="iva" name="IVA" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
                <Bar dataKey="credit_notes" name="Notas de crédito" fill={SERIES[2]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <ShareList title="Métodos de pagamento" rows={report.payment_methods} />
        <ShareList title="Categorias de produto" rows={report.categories} />
      </div>
    </div>
  );
}

export function RegionsTab({ report }: { report: Mosap3PayReport }) {
  const rows = report.regions;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Vendas por província</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows.length > 0 && (
          <div style={{ height: Math.max(160, rows.length * 32) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                <XAxis type="number" tickFormatter={kzShort} tickLine={false} axisLine={false} fontSize={11} />
                <YAxis type="category" dataKey="province" width={130} tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip formatter={(v: number) => fmtValue(v, "kz")} />
                <Bar dataKey="revenue" name="Receita" fill={SERIES[0]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Província</TableHead>
              <TableHead className="text-right">Receita</TableHead>
              <TableHead className="text-right">Vendas</TableHead>
              <TableHead className="text-right">Produtores</TableHead>
              <TableHead className="text-right">Fornecedores</TableHead>
              <TableHead className="text-right">Quota</TableHead>
              <TableHead className="text-right">Variação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">Sem vendas no período.</TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.province_id}>
                <TableCell className="font-medium">{r.province}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtValue(r.revenue, "kz")}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtValue(r.sales, "int")}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtValue(r.farmers, "int")}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtValue(r.suppliers, "int")}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtValue(r.share_pct, "pct")}</TableCell>
                <TableCell className="text-right"><ChangeBadge change={r.change_pct} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function RankingsTab({ report }: { report: Mosap3PayReport }) {
  const { products, farmers, suppliers } = report.rankings;
  const empty = (cols: number) => (
    <TableRow>
      <TableCell colSpan={cols} className="text-center text-muted-foreground">Sem dados no período.</TableCell>
    </TableRow>
  );
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Fornecedores</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Fornecedor</TableHead>
                <TableHead className="text-right">Vendas</TableHead>
                <TableHead className="text-right">Receita</TableHead>
                <TableHead className="text-right">Notas de crédito</TableHead>
                <TableHead className="text-right">Líquido</TableHead>
                <TableHead className="text-right">Quota</TableHead>
                <TableHead className="text-right">Variação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.length === 0 && empty(8)}
              {suppliers.map((s, i) => (
                <TableRow key={s.id}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{[s.nif && `NIF ${s.nif}`, s.province].filter(Boolean).join(" • ")}</p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(s.sales, "int")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(s.revenue, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(s.credit_notes, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{fmtValue(s.net, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(s.share_pct, "pct")}</TableCell>
                  <TableCell className="text-right"><ChangeBadge change={s.change_pct} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Produtos mais vendidos</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produto</TableHead>
                  <TableHead className="text-right">Qtd.</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Variação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.length === 0 && empty(4)}
                {products.map((p) => (
                  <TableRow key={p.name}>
                    <TableCell>
                      <p className="font-medium">{p.name}</p>
                      {p.category && <p className="text-xs text-muted-foreground">{p.category}</p>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtValue(p.quantity, "decimal")} {p.unit ?? ""}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtValue(p.total, "kz")}</TableCell>
                    <TableCell className="text-right"><ChangeBadge change={p.change_pct} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Produtores com mais compras</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produtor</TableHead>
                  <TableHead>Província</TableHead>
                  <TableHead className="text-right">Compras</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {farmers.length === 0 && empty(4)}
                {farmers.map((f) => (
                  <TableRow key={f.code}>
                    <TableCell>
                      <p className="font-medium">{f.name}</p>
                      <p className="text-xs text-muted-foreground">{f.code}</p>
                    </TableCell>
                    <TableCell>{f.province ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtValue(f.sales, "int")}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtValue(f.total, "kz")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function AgtTab({ report }: { report: Mosap3PayReport }) {
  const a = report.agt;
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between py-1 ${strong ? "border-t pt-2 font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="pb-2"><CardTitle className="text-base">IVA por taxa</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Taxa</TableHead>
                <TableHead className="text-right">Base</TableHead>
                <TableHead className="text-right">IVA</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Linhas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.iva_by_rate.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">Sem documentos no período.</TableCell>
                </TableRow>
              )}
              {a.iva_by_rate.map((v) => (
                <TableRow key={v.rate}>
                  <TableCell className="font-medium">{/^\d/.test(v.rate) ? `${v.rate}%` : v.rate}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(v.base, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(v.iva, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(v.total, "kz")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtValue(v.lines, "int")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Apuramento do período</CardTitle></CardHeader>
        <CardContent className="text-sm">
          {line("Base tributável", fmtValue(a.taxable_base, "kz"))}
          {line("IVA liquidado", fmtValue(a.iva_total, "kz"))}
          {line("IVA das notas de crédito", `− ${fmtValue(a.credit_notes_iva, "kz")}`)}
          {line("IVA a entregar", fmtValue(a.iva_due, "kz"), true)}
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge variant="secondary">{fmtValue(a.invoices, "int")} faturas</Badge>
            <Badge variant="secondary">{fmtValue(a.credit_notes, "int")} notas de crédito</Badge>
            {a.pending_agt > 0 && <Badge variant="destructive">{fmtValue(a.pending_agt, "int")} por comunicar à AGT</Badge>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{report.period.label} ({report.period.from} a {report.period.to})</p>
          {a.notes.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              {a.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
