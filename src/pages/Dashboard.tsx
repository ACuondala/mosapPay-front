import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parse } from "date-fns";
import { pt } from "date-fns/locale";
import {
  Users, Building2, MapPin, Loader2, BarChart3, PieChart as PieIcon, Activity, Sprout, Target, Gauge,
  TrendingUp, School, Map, HandCoins, Package, Wallet,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell, AreaChart, Area, LabelList,
} from "recharts";
import { useAuth } from "@/hooks/useAuth";
import { useDashboard } from "@/hooks/useDashboardData";
import { usePatecs } from "@/hooks/usePatecs";
import HeroHeader from "@/components/dashboard/HeroHeader";
import KpiCard from "@/components/dashboard/KpiCard";
import ChartCard from "@/components/dashboard/ChartCard";
import PeriodFilter, { type PeriodValue } from "@/components/dashboard/PeriodFilter";
import EcaBalanceTable from "@/components/dashboard/EcaBalanceTable";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";

const roleLabels: Record<string, string> = {
  admin: "Administrador",
  gestor_incentivos: "Gestor de Incentivos",
  senior_agricultura: "Sénior Agricultura",
  senior_monitoria: "Sénior Monitoria",
  junior_monitoria: "Júnior Monitoria",
  junior_agricultura: "Júnior Agricultura",
  senior_agronegocio: "Sénior Agronegócio",
  junior_agronegocio: "Júnior Agronegócio",
  tecnico_extensionista: "Técnico Extensionista",
};

/** Uma cor por gráfico de uma só série; as duas do género são distinguíveis com daltonismo. */
const SERIES = "hsl(var(--primary))";
const GENDER_COLORS = { F: "#e76624", M: "#338ced" } as const;

const formatNumber = (n: number | null | undefined) =>
  (n ?? 0).toLocaleString("pt-AO", { maximumFractionDigits: 1 });

const formatCurrency = (n: number | null | undefined) =>
  (n ?? 0).toLocaleString("pt-AO", { maximumFractionDigits: 0 }) + " Kz";

const compact = (v: number) => {
  const short = (n: number, suffix: string) => `${n.toLocaleString("pt-AO", { maximumFractionDigits: 1 })}${suffix}`;
  return v >= 1_000_000 ? short(v / 1_000_000, "M") : v >= 1000 ? short(v / 1000, "k") : String(v);
};

const monthLabel = (month: string) => format(parse(month, "yyyy-MM", new Date()), "MMM yy", { locale: pt });

const tooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "0.5rem",
  fontSize: "12px",
  boxShadow: "var(--shadow-elevated)",
};

const axisTick = { fontSize: 10, fill: "hsl(var(--muted-foreground))" };

const NoData = () => (
  <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">Sem dados</div>
);

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{children}</p>
);

const Dashboard = () => {
  const { roles } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<PeriodValue>({});
  const { data, isLoading, isError, isFetching, refetch } = useDashboard(period);
  const { patecs } = usePatecs({ activeOnly: true });
  const roleName = roles.length > 0 ? (roleLabels[roles[0]] ?? roles[0]) : "Utilizador";

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" role="status">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">A carregar painel…</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <ErrorState onRetry={() => refetch()} />
      </div>
    );
  }

  const { farmers, parcels, production, livestock, incentives, finance, suppliers, deltas } = data;
  const inPeriod = data.period !== null;
  const patecCount = (code: string) => farmers.by_patec.find((p) => p.code === code)?.total ?? 0;
  // Pela ordem do catálogo (também os pacotes sem produtores); "Sem PATEC" no fim, a cinzento.
  const patecData = [
    ...patecs.map((p) => ({ code: p.code, label: p.cultures ? `${p.name} (${p.cultures})` : p.name, total: patecCount(p.code), unassigned: false })),
    { code: "Sem PATEC", label: "Por atribuir", total: farmers.without_patec, unassigned: true },
  ];
  const knownGender = farmers.female + farmers.male;
  const genderData = knownGender === 0 ? [] : [
    { name: "Mulheres", key: "F" as const, value: farmers.female, pct: Math.round((farmers.female * 1000) / knownGender) / 10 },
    { name: "Homens", key: "M" as const, value: farmers.male, pct: Math.round((farmers.male * 1000) / knownGender) / 10 },
  ];
  const byMonth = incentives.by_month.map((m) => ({ ...m, label: monthLabel(m.month) }));
  const cultures = production.by_culture.map((c) => ({ ...c, yield_t: Math.round(c.yield_kg / 100) / 10 }));

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="relative">
        <HeroHeader
          roleName={roleName}
          filterScope={data.scope.type}
          filterLabel={data.scope.label}
          highlightLabel={inPeriod ? "Incentivos no período" : "Incentivos atribuídos"}
          highlightValue={formatCurrency(incentives.amount)}
          onRefresh={() => refetch()}
          refreshing={isFetching}
        />
        <div className="absolute right-4 top-4 z-10 md:right-6 md:top-6">
          <PeriodFilter value={period} onChange={setPeriod} />
        </div>
      </div>

      {inPeriod && (
        <p className="text-xs text-muted-foreground">
          Registos de {format(new Date(data.period!.from), "dd/MM/yyyy")} a {format(new Date(data.period!.to), "dd/MM/yyyy")}.
          As variações comparam com o período anterior da mesma duração; os saldos e a pecuária são os atuais.
        </p>
      )}

      <div>
        <SectionTitle>Visão Geral</SectionTitle>
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
          <KpiCard
            title="Produtores"
            value={formatNumber(farmers.total)}
            subtitle={`${formatNumber(farmers.eligible)} elegíveis para incentivo`}
            icon={Users}
            accent="primary"
            delay={0.05}
            delta={deltas?.farmers ?? null}
            to="/agricultores"
          />
          <KpiCard
            title="Parcelas"
            value={formatNumber(parcels.total)}
            subtitle={`${formatNumber(parcels.area_ha)} ha registados`}
            icon={MapPin}
            accent="success"
            delay={0.1}
            delta={deltas?.parcels ?? null}
            emptyHint={parcels.total === 0}
            to="/parcelas"
          />
          <KpiCard
            title="Fornecedores"
            value={formatNumber(suppliers.total)}
            subtitle={`${formatNumber(suppliers.active)} activos · ${formatNumber(suppliers.pending)} pendentes`}
            icon={Building2}
            accent="secondary"
            delay={0.15}
            emptyHint={suppliers.total === 0}
            to="/mosap3pay/fornecedores"
          />
        </div>
      </div>

      <div>
        <SectionTitle>Cobertura Operacional</SectionTitle>
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <KpiCard
            title="Incentivos"
            value={formatNumber(incentives.total)}
            subtitle={formatCurrency(incentives.amount)}
            icon={HandCoins}
            accent="warning"
            delay={0.05}
            delta={deltas?.incentives ?? null}
            emptyHint={incentives.total === 0}
            to="/incentivos"
          />
          <KpiCard
            title="ECAs com Produtores"
            value={formatNumber(farmers.ecas)}
            subtitle="Escolas de campo"
            icon={School}
            accent="primary"
            delay={0.1}
            emptyHint={farmers.ecas === 0}
            to="/escolas-campo"
          />
          <KpiCard
            title="Municípios Cobertos"
            value={formatNumber(farmers.municipalities)}
            subtitle="Com pelo menos 1 produtor"
            icon={Map}
            accent="success"
            delay={0.15}
            emptyHint={farmers.municipalities === 0}
          />
          <KpiCard
            title="Saldo dos Produtores"
            value={formatCurrency(finance.balance)}
            subtitle={`${formatCurrency(finance.received)} recebidos`}
            icon={Wallet}
            accent="info"
            delay={0.2}
            emptyHint={finance.received === 0}
          />
        </div>
      </div>

      <ChartCard
        title="Distribuição PATEC"
        description={`Produtores por pacote; um produtor com vários pacotes conta em cada um. Clique numa barra para abrir o PATEC.`}
        icon={Package}
        delay={0.1}
      >
        {patecData.every((d) => d.total === 0) ? <NoData /> : (
          <ResponsiveContainer width="100%" height={Math.max(160, patecData.length * 44 + 16)}>
            <BarChart data={patecData} layout="vertical" margin={{ top: 8, right: 56, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
              <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} allowDecimals={false} />
              <YAxis type="category" dataKey="code" tick={{ ...axisTick, fontSize: 11 }} width={90} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                formatter={(v: number, _n, item) => [`${formatNumber(v)} produtores`, item.payload.label]}
                labelFormatter={() => ""}
              />
              <Bar dataKey="total" name="Produtores" radius={[0, 4, 4, 0]} cursor="pointer" onClick={() => navigate("/patec")}>
                {patecData.map((d) => (
                  <Cell key={d.code} fill={d.unassigned ? "hsl(var(--muted-foreground))" : SERIES} />
                ))}
                <LabelList dataKey="total" position="right" formatter={(v: number) => formatNumber(v)} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <div>
        <SectionTitle>Performance & Impacto</SectionTitle>
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
          <KpiCard
            title="Utilização Incentivos"
            value={`${formatNumber(finance.utilization_rate)}%`}
            subtitle={`${formatCurrency(finance.spent)} de ${formatCurrency(finance.received)}`}
            icon={Target}
            accent={finance.utilization_rate >= 70 ? "success" : finance.utilization_rate >= 40 ? "warning" : "destructive"}
            delay={0.05}
            emptyHint={finance.received === 0}
          />
          <KpiCard
            title="Incentivos Pagos"
            value={formatCurrency(incentives.paid_amount)}
            subtitle={`${formatCurrency(incentives.pending_amount)} por pagar`}
            icon={TrendingUp}
            accent="info"
            delay={0.1}
            delta={deltas?.incentive_amount ?? null}
            emptyHint={incentives.amount === 0}
          />
          <KpiCard
            title="Produtividade"
            value={`${formatNumber(production.avg_yield_kg_ha)} kg/ha`}
            subtitle={`${formatNumber(production.yield_kg / 1000)} t colhidas`}
            icon={Gauge}
            accent="primary"
            delay={0.15}
            emptyHint={production.avg_yield_kg_ha === 0}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <ChartCard title="Incentivos por Estado" description="Valor de cada estado (Kz)" icon={Target} delay={0.1}>
          {incentives.by_status.length === 0 ? <NoData /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={incentives.by_status} layout="vertical" margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} />
                <YAxis type="category" dataKey="status" tick={{ ...axisTick, fontSize: 11 }} width={90} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                  formatter={(v: number, _n, item) => [`${formatCurrency(v)} (${formatNumber(item.payload.total)} incentivos)`, "Valor"]}
                />
                <Bar dataKey="amount" name="Valor" fill={SERIES} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="Evolução dos Incentivos"
          description={inPeriod ? "Valor por mês no período (Kz)" : "Valor por mês nos últimos 12 meses (Kz)"}
          icon={TrendingUp}
          delay={0.15}
        >
          {byMonth.every((m) => m.amount === 0) ? <NoData /> : (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={byMonth} margin={{ top: 8, right: 8, left: -8, bottom: 8 }}>
                <defs>
                  <linearGradient id="incentiveGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={SERIES} stopOpacity={0.5} />
                    <stop offset="95%" stopColor={SERIES} stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number, _n, item) => [`${formatCurrency(v)} (${formatNumber(item.payload.total)} incentivos)`, "Valor"]}
                />
                <Area type="monotone" dataKey="amount" name="Valor" stroke={SERIES} strokeWidth={2} fill="url(#incentiveGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChartCard title="Produtores por Província" description="Distribuição geográfica do registo" icon={BarChart3} delay={0.1}>
            {farmers.by_province.length === 0 ? <NoData /> : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={farmers.by_province} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} interval={0} angle={-25} textAnchor="end" height={60} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} formatter={(v: number) => [formatNumber(v), "Produtores"]} />
                  <Bar dataKey="total" name="Produtores" fill={SERIES} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Distribuição por Género" description="Equidade no registo" icon={PieIcon} delay={0.15}>
          <div className="space-y-3">
            {genderData.length === 0 ? <NoData /> : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={genderData} cx="50%" cy="50%" innerRadius={50} outerRadius={78} paddingAngle={2} dataKey="value" nameKey="name">
                    {genderData.map((g) => (
                      <Cell key={g.key} fill={GENDER_COLORS[g.key]} stroke="hsl(var(--card))" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string, item) => [`${formatNumber(v)} (${item.payload.pct}%)`, name]} />
                  <Legend
                    wrapperStyle={{ fontSize: 11 }}
                    iconType="circle"
                    formatter={(value: string, entry) => {
                      const pct = (entry.payload as unknown as { pct?: number })?.pct;
                      return <span className="text-foreground">{value} · {pct}%</span>;
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
            {farmers.no_gender > 0 && (
              <div className="rounded-lg border border-warning/30 bg-warning/5 p-2 text-[11px] text-foreground/80">
                ⚠ {formatNumber(farmers.no_gender)} produtores sem registo de género
              </div>
            )}
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Mulheres com Incentivo</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatNumber(incentives.female_farmers)} de {formatNumber(farmers.female)} agricultoras
                  </p>
                </div>
                <p className="font-heading text-2xl font-bold tracking-tight text-foreground">{formatNumber(incentives.female_pct)}%</p>
              </div>
            </div>
          </div>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2">
        <ChartCard title="Produção por Cultura" description="Área semeada (ha); a produção colhida está na dica" icon={Sprout} delay={0.2}>
          {cultures.length === 0 ? <NoData /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={cultures} layout="vertical" margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="culture" tick={axisTick} width={80} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                  formatter={(v: number, _n, item) => [`${formatNumber(v)} ha · ${formatNumber(item.payload.yield_t)} t colhidas · ${formatNumber(item.payload.total)} produções`, "Área"]}
                />
                <Bar dataKey="area_ha" name="Área (ha)" fill={SERIES} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Efectivo Pecuário" description="Cabeças por espécie; os produtores estão na dica" icon={Activity} delay={0.25}>
          {livestock.by_species.length === 0 ? <NoData /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={livestock.by_species} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="species" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                  formatter={(v: number, _n, item) => [`${formatNumber(v)} cabeças · ${formatNumber(item.payload.producers)} produtores`, "Efectivo"]}
                />
                <Bar dataKey="heads" name="Cabeças" fill={SERIES} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <ChartCard title="Incentivos por Província" description="Valor atribuído (Kz)" icon={HandCoins} delay={0.3}>
        {incentives.by_province.length === 0 ? <NoData /> : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={incentives.by_province} margin={{ top: 8, right: 8, left: -8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="name" tick={axisTick} interval={0} angle={-25} textAnchor="end" height={60} axisLine={false} tickLine={false} />
              <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={compact} />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
                formatter={(v: number, _n, item) => [`${formatCurrency(v)} (${formatNumber(item.payload.total)} incentivos)`, "Valor"]}
              />
              <Bar dataKey="amount" name="Valor" fill={SERIES} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <EcaBalanceTable provinces={data.scope.provinces} />

      {farmers.total === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card">
          <EmptyState
            icon={Users}
            title="Sem dados disponíveis"
            description={
              data.scope.type === "global"
                ? inPeriod ? "Não há produtores registados neste período." : "Ainda não existem produtores registados no sistema."
                : `Não existem produtores nas províncias/ECAs atribuídas ao seu perfil (${data.scope.label}).`
            }
            action={data.scope.type === "global" && !inPeriod ? { label: "Cadastrar primeiro produtor", onClick: () => navigate("/agricultores") } : undefined}
          />
        </div>
      )}
    </div>
  );
};

export default Dashboard;
