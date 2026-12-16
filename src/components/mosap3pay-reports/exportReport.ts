import * as XLSX from "xlsx";
import type { Mosap3PayReport, ReportValueFormat } from "@/integrations/api/mosap3payReports";

export const fmtValue = (v: number | null | undefined, format: ReportValueFormat): string => {
  const n = Number(v) || 0;
  switch (format) {
    case "kz":
      return new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 0 }).format(n) + " Kz";
    case "int":
      return new Intl.NumberFormat("pt-AO").format(Math.round(n));
    case "pct":
      return new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + "%";
    case "decimal":
      return new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 2 }).format(n);
  }
};

export const fmtChange = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${fmtValue(v, "pct")}`;

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const fileBase = (r: Mosap3PayReport) => `mosap3pay_relatorio_${r.period.from}_${r.period.to}`;

/** Excel com uma folha por secção (valores numéricos, não texto). */
export function exportReportXlsx(r: Mosap3PayReport) {
  const wb = XLSX.utils.book_new();
  const sheet = (name: string, rows: Record<string, unknown>[]) =>
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "": "Sem dados" }]), name);

  sheet("Resumo", [
    { Indicador: "Período", Valor: r.period.label },
    { Indicador: "Comparado com", Valor: r.compare_period?.label ?? "—" },
    ...r.filters.map((f) => ({ Indicador: "Filtro", Valor: f })),
    ...r.kpis.map((k) => ({ Indicador: k.label, Valor: k.value, Anterior: k.previous ?? "", "Variação %": k.change_pct ?? "" })),
    { Indicador: "Vendas pagas", Valor: r.sales_status.paid },
    { Indicador: "Vendas pendentes", Valor: r.sales_status.pending },
    { Indicador: "Vendas anuladas", Valor: r.sales_status.cancelled },
  ]);
  sheet("Análise", r.insights.map((i) => ({ Tipo: i.level, Título: i.title, Texto: i.text })));
  sheet("Evolução", r.timeline.map((t) => ({
    Período: t.label, Receita: t.revenue, "Receita anterior": t.previous_revenue ?? "", "Notas de crédito": t.credit_notes, IVA: t.iva, Vendas: t.sales,
  })));
  sheet("Regiões", r.regions.map((g) => ({
    Província: g.province, Receita: g.revenue, Vendas: g.sales, Produtores: g.farmers, Fornecedores: g.suppliers, "Quota %": g.share_pct, "Variação %": g.change_pct ?? "",
  })));
  sheet("Fornecedores", r.rankings.suppliers.map((s) => ({
    Fornecedor: s.name, NIF: s.nif ?? "", Província: s.province ?? "", Vendas: s.sales, Receita: s.revenue, "Notas de crédito": s.credit_notes, Líquido: s.net, "Quota %": s.share_pct, "Variação %": s.change_pct ?? "",
  })));
  sheet("Produtos", r.rankings.products.map((p) => ({
    Produto: p.name, Categoria: p.category ?? "", Quantidade: p.quantity, Unidade: p.unit ?? "", Total: p.total, "Quota %": p.share_pct, "Variação %": p.change_pct ?? "",
  })));
  sheet("Produtores", r.rankings.farmers.map((f) => ({ Código: f.code, Nome: f.name, Província: f.province ?? "", Compras: f.sales, Total: f.total })));
  sheet("Pagamentos", r.payment_methods.map((p) => ({ Método: p.label, Total: p.total, Vendas: p.count, "Quota %": p.share_pct })));
  sheet("IVA AGT", [
    ...r.agt.iva_by_rate.map((v) => ({ Taxa: v.rate, Base: v.base, IVA: v.iva, Total: v.total, Linhas: v.lines })),
    { Taxa: "Base tributável", Base: r.agt.taxable_base },
    { Taxa: "IVA liquidado", IVA: r.agt.iva_total },
    { Taxa: "IVA das notas de crédito", IVA: -r.agt.credit_notes_iva },
    { Taxa: "IVA a entregar", IVA: r.agt.iva_due },
  ]);

  XLSX.writeFile(wb, `${fileBase(r)}.xlsx`);
}

/** Relatório formatado numa janela de impressão ("Guardar como PDF"). */
export function exportReportPdf(r: Mosap3PayReport): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;

  const table = (head: string[], rows: (string | number)[][]) =>
    `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
      .map((row) => `<tr>${row.map((c, i) => `<td class="${i > 0 ? "num" : ""}">${esc(c)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;

  const kpis = r.kpis
    .map((k) => `<div class="kpi"><span>${esc(k.label)}</span><b>${esc(fmtValue(k.value, k.format))}</b>${
      k.change_pct !== null ? `<small>${esc(fmtChange(k.change_pct))}</small>` : ""}</div>`)
    .join("");

  w.document.write(`<!DOCTYPE html><html><head><title>MOSAP3Pay — Relatório de Vendas</title><style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #1a1a1a; font-size: 11px; }
    h1 { font-size: 18px; margin: 0 0 4px; } h2 { font-size: 13px; margin: 20px 0 6px; color: #2d6a2e; }
    p.sub { color: #666; margin: 0 0 12px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .kpi { border: 1px solid #ddd; border-radius: 6px; padding: 8px; } .kpi span { display: block; color: #666; }
    .kpi b { font-size: 14px; } .kpi small { display: block; color: #2d6a2e; }
    .insight { border-left: 3px solid #2d6a2e; padding: 4px 8px; margin: 4px 0; background: #f6faf6; }
    .insight.warning { border-color: #d97706; background: #fffbeb; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: left; } td.num { text-align: right; }
    th { background: #2d6a2e; color: #fff; } tr:nth-child(even) { background: #f9f9f9; }
    @media print { body { padding: 0; } h2 { break-after: avoid; } table { break-inside: auto; } }
  </style></head><body>
    <h1>MOSAP3Pay — Relatório de Vendas</h1>
    <p class="sub">${esc(r.period.label)}${r.compare_period ? ` • comparado com ${esc(r.compare_period.label)}` : ""}${
      r.filters.length ? ` • ${esc(r.filters.join(" • "))}` : ""} • gerado em ${esc(new Date(r.generated_at).toLocaleString("pt-AO"))} por ${esc(r.generated_by)}</p>
    <div class="kpis">${kpis}</div>
    ${r.insights.length ? `<h2>Análise automática</h2>${r.insights.map((i) => `<div class="insight ${i.level}"><b>${esc(i.title)}:</b> ${esc(i.text)}</div>`).join("")}` : ""}
    <h2>Evolução</h2>
    ${table(["Período", "Receita", "Anterior", "Notas de crédito", "IVA", "Vendas"], r.timeline.map((t) => [
      t.label, fmtValue(t.revenue, "kz"), t.previous_revenue === null ? "—" : fmtValue(t.previous_revenue, "kz"), fmtValue(t.credit_notes, "kz"), fmtValue(t.iva, "kz"), fmtValue(t.sales, "int"),
    ]))}
    <h2>Regiões</h2>
    ${table(["Província", "Receita", "Vendas", "Produtores", "Quota", "Variação"], r.regions.map((g) => [
      g.province, fmtValue(g.revenue, "kz"), fmtValue(g.sales, "int"), fmtValue(g.farmers, "int"), fmtValue(g.share_pct, "pct"), fmtChange(g.change_pct),
    ]))}
    <h2>Fornecedores</h2>
    ${table(["Fornecedor", "Vendas", "Receita", "Notas de crédito", "Líquido", "Quota", "Variação"], r.rankings.suppliers.map((s) => [
      s.name, fmtValue(s.sales, "int"), fmtValue(s.revenue, "kz"), fmtValue(s.credit_notes, "kz"), fmtValue(s.net, "kz"), fmtValue(s.share_pct, "pct"), fmtChange(s.change_pct),
    ]))}
    <h2>Produtos mais vendidos</h2>
    ${table(["Produto", "Quantidade", "Total", "Quota", "Variação"], r.rankings.products.map((p) => [
      p.name, `${fmtValue(p.quantity, "decimal")} ${p.unit ?? ""}`, fmtValue(p.total, "kz"), fmtValue(p.share_pct, "pct"), fmtChange(p.change_pct),
    ]))}
    <h2>IVA por taxa (AGT)</h2>
    ${table(["Taxa", "Base", "IVA", "Total", "Linhas"], r.agt.iva_by_rate.map((v) => [
      v.rate, fmtValue(v.base, "kz"), fmtValue(v.iva, "kz"), fmtValue(v.total, "kz"), fmtValue(v.lines, "int"),
    ]))}
    <p><b>IVA a entregar:</b> ${esc(fmtValue(r.agt.iva_due, "kz"))} (liquidado ${esc(fmtValue(r.agt.iva_total, "kz"))} − notas de crédito ${esc(fmtValue(r.agt.credit_notes_iva, "kz"))})</p>
  </body></html>`);
  w.document.close();
  w.print();
  return true;
}
