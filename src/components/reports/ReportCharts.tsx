import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import type { ReportResult } from "@/hooks/useReportData";

// Ordem fixa: a série mantém a cor seja qual for o filtro.
const COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-2, 160 60% 45%))",
  "hsl(var(--chart-3, 30 80% 55%))",
  "hsl(var(--chart-4, 280 65% 60%))",
  "hsl(var(--chart-5, 340 75% 55%))",
];

const compact = (v: number) => new Intl.NumberFormat("pt-AO", { notation: "compact" }).format(v);
const full = (v: number) => new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 2 }).format(v);

/** Máximo de regiões no gráfico (as maiores; a tabela tem todas). */
const MAX_BARS = 12;

/** Gráfico do relatório, com as séries que a API indica. */
export function ReportChart({ report }: { report: ReportResult }) {
  const series = report.chart.series.slice(0, COLORS.length);
  const data = report.rows
    .filter((r) => series.some((s) => Number(r[s.key]) > 0))
    .slice(0, MAX_BARS)
    .map((r) => ({ name: String(r.region), ...Object.fromEntries(series.map((s) => [s.key, Number(r[s.key]) || 0])) }));

  if (data.length === 0 || series.length === 0) return null;

  const stacked = report.chart.type === "stacked";

  return (
    <div className="mt-6 print:break-inside-avoid">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
        {report.group_by === "eca" ? "Por ECA" : "Por província"}
        {report.rows.length > data.length && ` — ${data.length} maiores`}
      </p>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} height={60} />
            <YAxis tick={{ fontSize: 10 }} tickFormatter={compact} />
            <Tooltip formatter={(v: number) => full(v)} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
            {series.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={COLORS[i]}
                stackId={stacked ? "a" : undefined}
                radius={stacked && i < series.length - 1 ? 0 : [4, 4, 0, 0]}
                maxBarSize={36}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
