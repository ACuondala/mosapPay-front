import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ListPager from "@/components/ListPager";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { History, ArrowUp, ArrowDown, Wallet, Receipt, Scale, Gift, FileText } from "lucide-react";
import { format, isValid } from "date-fns";
import { pt } from "date-fns/locale";
import { farmerProfileApi, type BalanceField, type TimelineEvent } from "@/integrations/api/farmerProfile";

type EventKind = TimelineEvent["kind"];

const FIELD_ICONS: Record<BalanceField, { icon: typeof Wallet; color: string }> = {
  valor_recebido: { icon: Wallet, color: "text-success" },
  total_gasto: { icon: Receipt, color: "text-warning" },
  saldo_final: { icon: Scale, color: "text-primary" },
};

const KIND_META: Record<EventKind, { label: string; icon: typeof Wallet; color: string }> = {
  saldo: { label: "Saldo", icon: Scale, color: "text-primary" },
  incentivo: { label: "Incentivo", icon: Gift, color: "text-success" },
  documento: { label: "Documento", icon: FileText, color: "text-muted-foreground" },
};

const formatKz = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const formatDate = (iso: string, withTime = true) => {
  const d = new Date(iso);
  if (!isValid(d)) return "—";
  return format(d, withTime ? "dd MMM yyyy 'às' HH:mm" : "dd MMM yyyy", { locale: pt });
};

const ALL_KINDS: EventKind[] = ["saldo", "incentivo", "documento"];
const PAGE_SIZE = 10;

/**
 * Histórico financeiro do agricultor. A API junta e ordena os eventos
 * (alterações de saldo, incentivos, documentos), filtra por tipo, pagina
 * (em cache Redis no servidor) e dá os totais atuais.
 */
export default function FarmerBalanceHistory({ farmerId }: { farmerId: string }) {
  const [activeKinds, setActiveKinds] = useState<Set<EventKind>>(new Set(ALL_KINDS));
  const [page, setPage] = useState(1);

  // Ordem fixa, para a chave da query não mudar com a ordem dos cliques.
  const kinds = useMemo(() => ALL_KINDS.filter((k) => activeKinds.has(k)), [activeKinds]);
  useEffect(() => { setPage(1); }, [farmerId, kinds]);

  const { data, isLoading: loading, isFetching } = useQuery({
    queryKey: ["farmer_finance", farmerId, "timeline", kinds, page],
    queryFn: () => farmerProfileApi.timeline(farmerId, {
      page,
      per_page: PAGE_SIZE,
      kinds: kinds.length === ALL_KINDS.length ? undefined : kinds,
    }),
    placeholderData: (prev) => prev,
  });
  const timeline = data?.data;
  const filteredEvents = timeline?.events ?? [];
  const totalEvents = data?.meta.total ?? 0;

  const toggleKind = (k: EventKind) => {
    setActiveKinds((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      // Garante pelo menos um filtro ativo
      if (next.size === 0) return prev;
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-primary" />
        <h3 className="font-heading font-semibold text-lg">Histórico Financeiro</h3>
      </div>

      {/* Valores actuais */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(FIELD_ICONS) as BalanceField[]).map((f) => {
          const meta = FIELD_ICONS[f];
          const Icon = meta.icon;
          const total = timeline?.totals[f];
          const lastChange = total?.last_change;
          return (
            <Card key={f} className="p-3">
              <div className="flex items-center gap-2 mb-2">
                <Icon className={`h-4 w-4 ${meta.color}`} />
                <span className="text-xs font-medium text-muted-foreground">{total?.label ?? f}</span>
              </div>
              <div className="text-sm font-semibold">{formatKz(total?.value ?? 0)} Kz</div>
              <div className="text-xs text-muted-foreground mt-1">
                {lastChange ? lastChange.source : "Sem alterações registadas"}
              </div>
              {lastChange && (
                <div className="text-xs text-muted-foreground">{formatDate(lastChange.date)}</div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(KIND_META) as EventKind[]).map((k) => {
          const meta = KIND_META[k];
          const Icon = meta.icon;
          const active = activeKinds.has(k);
          return (
            <Button
              key={k}
              type="button"
              variant={active ? "default" : "outline"}
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => toggleKind(k)}
            >
              <Icon className="h-3 w-3 mr-1" />
              {meta.label}
            </Button>
          );
        })}
      </div>

      {/* Timeline unificada */}
      <Card className="overflow-hidden">
        <div className="p-3 border-b bg-muted/40 flex items-center justify-between">
          <span className="text-sm font-medium">Linha temporal de eventos</span>
          <span className="text-xs text-muted-foreground">
            {totalEvents} {totalEvents === 1 ? "evento" : "eventos"}
          </span>
        </div>
        {loading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            Nenhum evento registado para os filtros selecionados.
          </div>
        ) : (
          <ul className="divide-y">
            {filteredEvents.map((e) => {
              const meta = KIND_META[e.kind];
              const Icon = meta.icon;
              const positive = e.direction === "in";
              const negative = e.direction === "out";
              return (
                <li key={e.id} className="p-3 flex items-start gap-3">
                  <div className={`mt-0.5 ${meta.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm truncate">{e.title}</span>
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {meta.label}
                      </Badge>
                      {e.source && (
                        <Badge variant="secondary" className="text-[10px] font-normal">
                          {e.source}
                        </Badge>
                      )}
                      {e.amount !== null && e.amount !== undefined && e.amount !== 0 && (
                        <span
                          className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                            positive ? "text-success" : negative ? "text-destructive" : ""
                          }`}
                        >
                          {positive ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : negative ? (
                            <ArrowDown className="h-3 w-3" />
                          ) : null}
                          {formatKz(Math.abs(e.amount))} Kz
                        </span>
                      )}
                    </div>
                    {e.description && (
                      <div className="text-xs text-muted-foreground mt-0.5 truncate">
                        {e.description}
                      </div>
                    )}
                    <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                      <span>{formatDate(e.date)}</span>
                      {!e.has_business_date && (
                        <span
                          className="text-[10px] italic text-muted-foreground/80"
                          title="Data de negócio em falta — a usar data de criação como fallback"
                        >
                          (data de registo)
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <ListPager meta={data?.meta} onPageChange={setPage} loading={isFetching && !loading} />
      </Card>
    </div>
  );
}
