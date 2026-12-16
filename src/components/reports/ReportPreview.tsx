import { motion } from "framer-motion";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { Loader2, Inbox, Lightbulb, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { getErrorMessage } from "@/integrations/api/client";
import { ReportChart } from "./ReportCharts";
import { useReportData, type ReportFilters, type ReportFormat, type ReportInsight } from "@/hooks/useReportData";

type Props = {
  reportType: string;
  filters: ReportFilters;
};

const formatValue = (v: number | string | undefined, fmt: ReportFormat): string => {
  if (fmt === "text") return String(v ?? "—");
  const n = Number(v) || 0;
  switch (fmt) {
    case "int":
      return new Intl.NumberFormat("pt-AO").format(Math.round(n));
    case "decimal":
      return new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
    case "kz":
      return new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 0 }).format(n) + " Kz";
    case "pct":
      return new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + "%";
  }
};

const INSIGHT_STYLE: Record<ReportInsight["level"], { icon: typeof Info; classes: string }> = {
  warning: { icon: AlertTriangle, classes: "border-warning/40 bg-warning/5 text-warning" },
  success: { icon: CheckCircle2, classes: "border-success/40 bg-success/5 text-success" },
  info: { icon: Info, classes: "border-primary/30 bg-primary/5 text-primary" },
};

const thClass = "text-left px-3 py-2 font-semibold text-xs uppercase tracking-wider text-muted-foreground bg-muted/50 border border-border";
const tdClass = "px-3 py-2 border border-border text-sm";
const tfClass = "px-3 py-2 border border-border text-sm font-bold bg-muted/30";

/** Pré-visualização (e impressão) de um relatório calculado na API. */
const ReportPreview = ({ reportType, filters }: Props) => {
  const { data: report, isLoading, isFetching, error } = useReportData(reportType, filters);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground border rounded-xl bg-card">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        <span className="text-sm">A gerar relatório…</span>
      </div>
    );
  }
  if (error || !report) {
    return <div className="p-6 text-sm text-destructive border rounded-xl bg-card">{getErrorMessage(error)}</div>;
  }

  const generatedAt = new Date(report.generated_at);
  const hasData = report.rows.length > 0;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className={cn("bg-card border border-border rounded-xl overflow-hidden print:border-0 print:rounded-none print:shadow-none", isFetching && "opacity-70")} id="report-print-area">
        {/* Cabeçalho */}
        <div className="p-6 border-b border-border print:p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.report} />
              <div>
                <h2 className="font-heading font-bold text-base">MOSAP3 — Projecto Mosap3</h2>
                <p className="text-xs text-muted-foreground">República de Angola • Ministério da Agricultura e Pescas</p>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>Gerado em: {format(generatedAt, "dd/MM/yyyy HH:mm")}</p>
              <p>Utilizador: {report.generated_by}</p>
            </div>
          </div>
        </div>

        {/* Título e filtros */}
        <div className="px-6 py-4 bg-primary/5 border-b border-border print:px-4">
          <h3 className="font-heading font-bold text-lg text-primary">{report.title}</h3>
          {report.filters.length > 0 ? (
            <div className="flex flex-wrap gap-2 mt-2">
              {report.filters.map((f) => (
                <span key={f} className="text-xs bg-muted px-2 py-1 rounded-md">{f}</span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground mt-1">Sem filtros aplicados — todas as províncias que pode ver</p>
          )}
          {report.date_filter ? (
            <p className="text-[11px] text-muted-foreground mt-1">O período filtra pela {report.date_filter.toLowerCase()}.</p>
          ) : (
            <p className="text-[11px] text-muted-foreground mt-1">Valores acumulados: o período não se aplica a este relatório.</p>
          )}
        </div>

        <div className="p-6 print:p-4 space-y-6">
          {/* Indicadores */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {report.summary.map((k) => (
              <div key={k.label} className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="text-lg font-bold font-mono mt-1">{formatValue(k.value, k.format)}</p>
              </div>
            ))}
          </div>

          {/* Análise automática */}
          {report.insights.length > 0 && (
            <div className="space-y-2 print:break-inside-avoid">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <Lightbulb className="h-3.5 w-3.5" /> Análise automática
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                {report.insights.map((i) => {
                  const style = INSIGHT_STYLE[i.level];
                  const Icon = style.icon;
                  return (
                    <div key={i.title} className={cn("rounded-lg border p-3 flex gap-2", style.classes)}>
                      <Icon className="h-4 w-4 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold">{i.title}</p>
                        <p className="text-xs text-foreground/80 mt-0.5">{i.text}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tabela */}
          {hasData ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr>
                    {report.columns.map((c) => (
                      <th key={c.key} className={cn(thClass, c.format !== "text" && "text-right")}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((r) => (
                    <tr key={r.key} className="hover:bg-muted/20">
                      {report.columns.map((c) => (
                        <td key={c.key} className={cn(tdClass, c.format !== "text" && "text-right font-mono")}>
                          {c.key === "region" ? r.region : formatValue(r[c.key], c.format)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    {report.columns.map((c) => (
                      <td key={c.key} className={cn(tfClass, c.format !== "text" && "text-right font-mono")}>
                        {c.key === "region" ? "TOTAL" : formatValue(report.totals[c.key], c.format)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Inbox className="h-8 w-8 mb-2 opacity-50" />
              <p className="text-sm">Sem regiões para os filtros aplicados.</p>
            </div>
          )}

          <ReportChart report={report} />
        </div>

        <div className="px-6 py-3 border-t border-border text-xs text-muted-foreground text-center print:px-4">
          <p>MOSAP3 — Relatório gerado automaticamente • {format(generatedAt, "dd 'de' MMMM 'de' yyyy", { locale: pt })}</p>
        </div>
      </div>
    </motion.div>
  );
};

export default ReportPreview;
