import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import BatchDistributionDialog from "@/components/incentivos/BatchDistributionDialog";
import ImportValoresRecebidosDialog from "@/components/incentivos/ImportValoresRecebidosDialog";
import { Plus, Search, Gift, Clock, CheckCircle2, XCircle, ChevronLeft, ChevronRight, TrendingUp, Building2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton, CardListSkeleton } from "@/components/ui/loading-skeletons";
import { ErrorState } from "@/components/ui/error-state";
import StatCard from "@/components/StatCard";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import FarmerCombobox from "@/components/FarmerCombobox";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { Badge } from "@/components/ui/badge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorMessage } from "@/integrations/api/client";
import { incentivesApi, INCENTIVE_STATUSES, type ApiIncentive, type IncentiveStatus } from "@/integrations/api/incentives";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { toast } from "@/hooks/use-toast";
import { FARMERS_KEY } from "@/hooks/useFarmers";

const ITEMS_PER_PAGE = 10;
const formatKz = (value: number) => `${value.toLocaleString("pt-AO")} Kz`;

const incentiveStatusBadge = (status: string) =>
  status === "Pago" ? "badge-active" :
  status === "Ativo" ? "badge-info" :
  status === "Pendente" || status === "Processando" ? "badge-pending" : "badge-suspended";

const Incentivos = () => {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await incentivesApi.updateStatus(id, status as IncentiveStatus);
      queryClient.invalidateQueries({ queryKey: ["farmer_incentives"] });
      // O valor recebido e o saldo do agricultor mudam com o incentivo.
      queryClient.invalidateQueries({ queryKey: FARMERS_KEY });
    } catch (err) {
      toast({ title: "Erro ao alterar estado", description: getErrorMessage(err), variant: "destructive" });
    }
  };

  // Form state
  const [formFarmer, setFormFarmer] = useState("");
  const [formFarmerId, setFormFarmerId] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formMethod] = useState("Unitel Money");
  const [saving, setSaving] = useState(false);

  // Pesquisa, filtro, paginação e totais são feitos pela API (/farmer-incentives).
  const searchDebounced = useDebouncedValue(search.trim(), 300);
  const { data: incentivePage, isLoading, isError, refetch } = useQuery({
    queryKey: ["farmer_incentives", searchDebounced, statusFilter, page],
    queryFn: () => incentivesApi.list({
      search: searchDebounced || undefined,
      status: statusFilter === "all" ? undefined : statusFilter,
      page,
      per_page: ITEMS_PER_PAGE,
    }),
    placeholderData: (prev) => prev,
  });

  useEffect(() => { setPage(1); }, [searchDebounced, statusFilter]);

  const paginated: ApiIncentive[] = incentivePage?.data ?? [];
  const totalCount = incentivePage?.meta.total ?? 0;
  const totalPages = incentivePage?.meta.last_page ?? 1;
  const summary = incentivePage?.summary;

  // Totais (sobre todos os incentivos visíveis, calculados pela API)
  const totalDistribuido = summary?.total_distributed ?? 0;
  const totalGasto = summary?.total_paid ?? 0;
  const totalRemanescente = summary?.total_remaining ?? 0;
  const totalPendente = summary?.pending_count ?? 0;
  const provinciaData = summary?.by_province ?? [];
  const ecaData = summary?.by_eca ?? [];
  const topEca = ecaData[0];

  const CHART_COLORS = ["hsl(var(--primary))", "hsl(var(--accent))", "hsl(142 71% 45%)", "hsl(38 92% 50%)", "hsl(280 65% 60%)", "hsl(200 80% 50%)"];

  const handleSubmit = async () => {
    if (!formFarmerId || !formAmount) {
      toast({ title: "Preencha todos os campos obrigatórios", variant: "destructive" });
      return;
    }
    // O código, a data (hoje) e o estado (Pendente) são definidos pela API.
    setSaving(true);
    try {
      await incentivesApi.create({ farmer_id: formFarmerId, amount: formAmount, method: formMethod });
    } catch (err) {
      toast({ title: "Erro ao registar", description: getErrorMessage(err), variant: "destructive" });
      return;
    } finally {
      setSaving(false);
    }
    toast({ title: "Incentivo registado com sucesso" });
    queryClient.invalidateQueries({ queryKey: ["farmer_incentives"] });
      // O valor recebido e o saldo do agricultor mudam com o incentivo.
      queryClient.invalidateQueries({ queryKey: FARMERS_KEY });
    setDialogOpen(false);
    setFormFarmer(""); setFormFarmerId(""); setFormAmount("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Gestão de Incentivos</h1>
          <p className="text-muted-foreground text-sm mt-1">Distribuição e acompanhamento de incentivos via Unitel Money</p>
        </div>
        <div className="flex items-center gap-2">
          <ImportValoresRecebidosDialog />
          <BatchDistributionDialog />
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="h-4 w-4" />Novo Incentivo</Button>
            </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader><DialogTitle className="font-heading">Registar Incentivo</DialogTitle></DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Agricultor *</Label>
                <FarmerCombobox value={formFarmer} onChange={(code, farmer) => { setFormFarmer(code); setFormFarmerId(farmer?.id ?? ""); }} placeholder="Selecionar agricultor" />
              </div>
              <div className="space-y-2">
                  <Label>Valor (Kz) *</Label>
                  <Input placeholder="0.00" value={formAmount} onChange={(e) => setFormAmount(e.target.value)} />
                </div>
              <Button onClick={handleSubmit} disabled={saving}>Registar Incentivo</Button>
            </div>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Distribuído" value={formatKz(totalDistribuido)} change={`${summary?.count ?? 0} incentivos`} icon={Gift} />
        <StatCard title="Total Gasto" value={formatKz(totalGasto)} change={totalDistribuido > 0 ? `${Math.round(totalGasto / totalDistribuido * 100)}% do total` : "—"} changeType="positive" icon={CheckCircle2} iconBg="hsl(var(--success) / 0.15)" />
        <StatCard title="Total Remanescente" value={formatKz(totalRemanescente)} change={totalDistribuido > 0 ? `${Math.round(totalRemanescente / totalDistribuido * 100)}% por utilizar` : "—"} changeType="neutral" icon={Clock} iconBg="hsl(var(--warning) / 0.15)" />
        <StatCard title="Pendentes" value={String(totalPendente)} change="Aguardando processamento" changeType="negative" icon={XCircle} iconBg="hsl(var(--destructive) / 0.15)" />
      </div>

      {topEca && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="p-4 flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                <TrendingUp className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">ECA com maior gasto em incentivos</p>
                <p className="text-lg font-bold">{topEca.name}</p>
              </div>
              <Badge className="ml-auto text-base px-4 py-1">{formatKz(topEca.value)}</Badge>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Chart */}
      {provinciaData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" /> Gastos por Província
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={provinciaData} layout="vertical" margin={{ left: 10, right: 20, top: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                <XAxis type="number" tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }} />
                <Tooltip formatter={(value: number) => formatKz(value)} contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} name="Total Gasto">
                  {provinciaData.map((_, index) => (
                    <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Pesquisar por agricultor, telefone ou código..." className="pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {INCENTIVE_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Table */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        {isError ? (
          <Card><ErrorState onRetry={() => refetch()} /></Card>
        ) : (
        <Card className="p-0 overflow-hidden">
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Código</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Agricultor</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Tipo</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Valor</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Província</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Estado</th>
                  <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Data</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <TableRowsSkeleton rows={6} cols={7} />
                ) : paginated.length === 0 ? (
                  <tr><td colSpan={7} className="p-0"><EmptyState size="sm" icon={Gift} /></td></tr>
                ) : paginated.map((inc) => (
                  <tr key={inc.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-3 font-mono text-xs text-muted-foreground">{inc.incentive_code}</td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium">{inc.farmer?.full_name || "—"}</p>
                        <p className="text-xs text-muted-foreground">{inc.farmer?.phone || "—"}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">{inc.type}</td>
                    <td className="px-4 py-3 font-semibold">{formatKz(inc.amount)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{inc.farmer?.province || "—"}</td>
                    <td className="px-4 py-3">
                      <Select value={inc.status} onValueChange={(v) => handleStatusChange(inc.id, v)}>
                        <SelectTrigger className={`h-auto w-auto border-0 gap-1 px-2.5 py-0.5 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:opacity-60 text-xs ${incentiveStatusBadge(inc.status)}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INCENTIVE_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{inc.incentive_date || (inc.created_at ? new Date(inc.created_at).toLocaleDateString("pt-AO") : "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile card list */}
          <div className="md:hidden divide-y divide-border">
            {isLoading ? (
              <CardListSkeleton count={5} />
            ) : paginated.length === 0 ? (
              <EmptyState size="sm" icon={Gift} />
            ) : paginated.map((inc) => (
              <div key={inc.id} className="p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm truncate">{inc.farmer?.full_name || "—"}</p>
                  <Select value={inc.status} onValueChange={(v) => handleStatusChange(inc.id, v)}>
                    <SelectTrigger className={`h-auto w-auto flex-shrink-0 border-0 gap-1 px-2 py-0.5 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:opacity-60 text-[10px] ${incentiveStatusBadge(inc.status)}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INCENTIVE_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="font-mono">{inc.incentive_code}</span>
                  <span>•</span>
                  <span>{inc.type}</span>
                  <span>•</span>
                  <span className="font-semibold text-foreground">{formatKz(inc.amount)}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span>{inc.farmer?.province || "—"}</span>
                  <span>•</span>
                  <span>{inc.incentive_date || (inc.created_at ? new Date(inc.created_at).toLocaleDateString("pt-AO") : "—")}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 md:px-6 py-3 border-t border-border flex items-center justify-between text-xs md:text-sm text-muted-foreground">
            <span>{totalCount > 0 ? (page - 1) * ITEMS_PER_PAGE + 1 : 0}–{Math.min(page * ITEMS_PER_PAGE, totalCount)} de {totalCount}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-sm font-medium">{page} / {totalPages || 1}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </Card>
        )}
      </motion.div>
    </div>
  );
};

export default Incentivos;
