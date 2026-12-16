import { useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Users, User, Search, ChevronRight, School, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { FinancialSummaryCards } from "@/components/FinancialSummaryCards";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { ApiError, getErrorMessage } from "@/integrations/api/client";
import {
  ECAS_KEY,
  ECA_STATUS_LABELS,
  ecasApi,
  type ApiEca,
  type EcaFilters,
  type EcaStatus,
} from "@/integrations/api/ecas";

const PAGE_SIZE = 48;
const fmt = (n: number) => n.toLocaleString("pt-AO");

/** Sem permissão, sessão ou registo: repetir o pedido não muda a resposta. */
const retryUnlessFinal = (count: number, err: unknown) =>
  !(err instanceof ApiError && [401, 403, 404].includes(err.status)) && count < 2;

const SchoolCard = ({ school, index }: { school: ApiEca; index: number }) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: Math.min(index * 0.03, 0.3) }}
  >
    <Link to={`/escolas/${school.id}`} aria-label={`Abrir perfil da escola ${school.name}`}>
      <Card className="group p-5 hover:shadow-md transition-all cursor-pointer hover:border-primary/40 h-full">
        <div className="flex items-start justify-between mb-3 gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-heading font-semibold text-base truncate group-hover:text-primary transition-colors">
              {school.name}
            </h3>
            <div className="flex items-center gap-1 text-muted-foreground text-xs mt-1">
              <MapPin className="h-3 w-3" />
              <span className="truncate">
                {[school.village, school.municipality?.name].filter(Boolean).join(" · ") || "Aldeia não registada"}
              </span>
            </div>
          </div>
          <Badge variant={school.status === "active" ? "default" : "secondary"} className="text-xs shrink-0">
            {ECA_STATUS_LABELS[school.status] ?? school.status}
          </Badge>
        </div>
        <div className="flex items-center gap-4 pt-3 border-t border-border">
          <div className="flex items-center gap-1.5 text-sm">
            <Users className="h-4 w-4 text-primary" />
            <span className="font-semibold">{fmt(school.total_farmers ?? 0)}</span>
            <span className="text-muted-foreground text-xs">produtores</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm min-w-0 flex-1">
            <User className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground text-xs truncate">{school.technician || "Sem técnico"}</span>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
      </Card>
    </Link>
  </motion.div>
);

/** Escolas paginadas na API (filtros e pesquisa feitos lá), com "Carregar mais". */
function useEcaPages(filters: Omit<EcaFilters, "page" | "per_page">, enabled = true) {
  return useInfiniteQuery({
    queryKey: [...ECAS_KEY, "list", filters],
    queryFn: ({ pageParam }) => ecasApi.list({ ...filters, per_page: PAGE_SIZE, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    enabled,
    retry: retryUnlessFinal,
  });
}

/** Grelha de escolas com os estados de carregamento, erro e "Carregar mais". */
function SchoolGrid({
  query,
  emptyTitle,
  emptyDescription,
}: {
  query: ReturnType<typeof useEcaPages>;
  emptyTitle: string;
  emptyDescription: string;
}) {
  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = query;
  const schools = data?.pages.flatMap((p) => p.data) ?? [];
  const total = data?.pages[0]?.meta.total ?? 0;

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-[118px] rounded-lg" />
        ))}
      </div>
    );
  }

  if (error && schools.length === 0) {
    return (
      <ErrorState
        title="Não foi possível carregar as escolas"
        description={getErrorMessage(error)}
        error={error instanceof Error ? error : null}
        onRetry={() => refetch()}
        className="py-8"
      />
    );
  }

  if (schools.length === 0) {
    return <EmptyState icon={Search} title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="space-y-3 pt-2">
      <p className="text-xs text-muted-foreground">
        A mostrar {fmt(schools.length)} de {fmt(total)} escolas.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {schools.map((school, i) => (
          <SchoolCard key={school.id} school={school} index={i % PAGE_SIZE} />
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
      {hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className="gap-2">
            {isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />}
            Carregar mais escolas
          </Button>
        </div>
      )}
    </div>
  );
}

/** Escolas de um município: só pedidas quando o acordeão abre. */
const MunicipalitySchools = ({ municipalityId }: { municipalityId: string }) => (
  <SchoolGrid
    query={useEcaPages({ municipality_id: municipalityId })}
    emptyTitle="Sem escolas neste município"
    emptyDescription="Não há escolas de campo que possa ver neste município."
  />
);

const ProvinciaEscolas = () => {
  const { slug = "" } = useParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | EcaStatus>("all");
  const search = useDebouncedValue(searchTerm.trim(), 350);

  // ⚠️ Todos os hooks têm de ser chamados antes de qualquer early return,
  // caso contrário o React lança o erro #310 ("Rendered more hooks than during the previous render").
  const { data: overview, isLoading: loading, error, refetch, isFetching } = useQuery({
    queryKey: [...ECAS_KEY, "province", slug],
    queryFn: () => ecasApi.province(slug),
    enabled: !!slug,
    retry: retryUnlessFinal,
  });

  const province = overview?.province ?? null;
  const totals = overview?.totals;
  const municipalitiesWith = useMemo(() => overview?.municipalities.filter((m) => m.ecas > 0) ?? [], [overview]);
  const municipalitiesWithout = useMemo(() => overview?.municipalities.filter((m) => m.ecas === 0) ?? [], [overview]);
  const hasSchools = (totals?.ecas ?? 0) > 0;

  const allSchools = useEcaPages(
    { province_id: province?.id, search: search || undefined, status: statusFilter === "all" ? undefined : statusFilter },
    !!province && hasSchools,
  );

  // Outras províncias com escolas, sugeridas quando esta não tem nenhuma.
  const { data: summary } = useQuery({
    queryKey: [...ECAS_KEY, "summary"],
    queryFn: ecasApi.summary,
    enabled: !!overview && !hasSchools,
    retry: false,
  });
  const suggestedProvinces = useMemo(
    () =>
      (summary?.provinces ?? [])
        .filter((p) => p.id !== province?.id && p.ecas > 0 && p.slug)
        .sort((a, b) => b.ecas - a.ecas)
        .slice(0, 6),
    [summary, province],
  );

  const financial = overview?.finance
    ? {
        recebido: overview.finance.received,
        gasto: overview.finance.spent,
        saldo: overview.finance.balance,
        beneficiarios: overview.finance.beneficiaries,
        totalFarmers: overview.finance.farmers,
        utilizationPct: overview.finance.utilization_pct,
      }
    : null;

  const defaultOpen = municipalitiesWith.length > 0 ? [municipalitiesWith[0].id] : [];

  // Early returns só DEPOIS de todos os hooks acima.
  if (loading) {
    return (
      <div className="space-y-6">
        {/* Breadcrumb skeleton */}
        <Skeleton className="h-4 w-64" />

        {/* Header skeleton */}
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10 rounded-md" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>

        {/* Summary cards skeleton */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4 space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-16" />
            </Card>
          ))}
        </div>

        {/* Financial summary skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4 space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-7 w-32" />
              <Skeleton className="h-3 w-20" />
            </Card>
          ))}
        </div>

        {/* Tabs skeleton */}
        <div className="flex gap-2">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-9 w-36" />
        </div>

        {/* School cards skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              <div className="flex items-center gap-4 pt-3 border-t border-border">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-24" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const notFound = error instanceof ApiError && error.status === 404;

  if (error && !notFound) {
    const denied = error instanceof ApiError && error.status === 403;
    return (
      <div className="space-y-6">
        <Link to="/escolas">
          <Button variant="ghost" className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar</Button>
        </Link>
        <Card>
          <ErrorState
            title={denied ? "Sem acesso às escolas de campo" : "Não foi possível carregar a província"}
            description={getErrorMessage(error)}
            error={error instanceof Error ? error : null}
            onRetry={denied ? undefined : () => refetch()}
          />
          {isFetching && <p className="pb-6 text-center text-xs text-muted-foreground">A tentar novamente…</p>}
        </Card>
      </div>
    );
  }

  if (!province || !totals) {
    return (
      <div className="space-y-6">
        <Link to="/escolas">
          <Button variant="ghost" className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar</Button>
        </Link>
        <EmptyState
          icon={MapPin}
          title="Província não encontrada"
          description={`Não existe nenhuma província com o endereço "${slug}". Volte às Escolas de Campo e escolha uma província da lista.`}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumbs */}
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/escolas">Escolas de Campo</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{province.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to="/escolas">
          <Button variant="ghost" size="icon" aria-label="Voltar"><ArrowLeft className="h-4 w-4" /></Button>
        </Link>
        <div>
          <h1 className="page-title">{province.name}</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Escolas de campo na província de {province.name}
            {province.capital ? ` • Capital: ${province.capital}` : ""}
          </p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Total Escolas</p>
          <p className="text-2xl font-bold">{fmt(totals.ecas)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Total Produtores</p>
          <p className="text-2xl font-bold">{fmt(totals.farmers)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Municípios com escolas</p>
          <p className="text-2xl font-bold">
            {fmt(totals.municipalities_with_ecas)}
            <span className="text-sm font-normal text-muted-foreground"> de {fmt(totals.municipalities)}</span>
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Escolas Activas</p>
          <p className="text-2xl font-bold">{fmt(totals.active)}</p>
        </Card>
      </div>

      {/* Resumo Financeiro da Província */}
      {/* Só com a permissão farmers.view (a API manda finance = null sem ela). */}
      {financial && <FinancialSummaryCards title={`Resumo Financeiro — ${province.name}`} data={financial} />}

      {/* Conteúdo principal: empty state amigável OU tabs */}
      {!hasSchools ? (
        <Card className="p-8 md:p-12">
          <div className="flex flex-col items-center text-center max-w-xl mx-auto">
            <div className="mb-5 h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
              <School className="h-10 w-10 text-primary" />
            </div>
            <h2 className="text-xl font-heading font-semibold text-foreground mb-2">
              Sem escolas de campo em {province.name}
            </h2>
            <p className="text-sm text-muted-foreground mb-6">
              Esta província ainda não tem escolas de campo registadas
              {totals.municipalities > 0
                ? ` em nenhum dos seus ${totals.municipalities} municípios.`
                : "."}{" "}
              Volte à lista geral ou escolha outra província para continuar.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 mb-8">
              <Link to="/escolas">
                <Button variant="default" className="gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  Voltar a Escolas de Campo
                </Button>
              </Link>
            </div>

            {suggestedProvinces.length > 0 && (
              <div className="w-full">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                  Outras províncias com escolas
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {suggestedProvinces.map((p) => (
                    <Link key={p.id} to={`/escolas/provincia/${p.slug}`}>
                      <Button variant="outline" size="sm" className="gap-2">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        {p.name}
                        <Badge variant="secondary" className="text-xs ml-1">
                          {fmt(p.ecas)}
                        </Badge>
                      </Button>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>
      ) : (
        <Tabs defaultValue="por-municipio" className="space-y-4">
        <TabsList>
          <TabsTrigger value="por-municipio">Visão por Município ({municipalitiesWith.length})</TabsTrigger>
          <TabsTrigger value="todas">Todas as Escolas ({fmt(totals.ecas)})</TabsTrigger>
          <TabsTrigger value="sem-escolas">Sem Escolas ({municipalitiesWithout.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Por Município com Accordion */}
        <TabsContent value="por-municipio" className="space-y-2">
          {municipalitiesWith.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="Nenhum município com escolas"
              description="Esta província ainda não tem escolas de campo registadas."
            />
          ) : (
            <Accordion type="multiple" defaultValue={defaultOpen} className="space-y-2">
              {municipalitiesWith.map((municipality) => (
                <AccordionItem
                  key={municipality.id}
                  value={municipality.id}
                  className="border rounded-lg px-4 bg-card"
                >
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-3 flex-1">
                      <MapPin className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-heading font-semibold text-base">{municipality.name}</span>
                      <Badge variant="outline" className="text-xs ml-auto mr-2">
                        {fmt(municipality.ecas)} {municipality.ecas === 1 ? "escola" : "escolas"} • {fmt(municipality.farmers)} produtores
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <MunicipalitySchools municipalityId={municipality.id} />
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </TabsContent>

        {/* Tab 2: Todas as escolas com pesquisa */}
        <TabsContent value="todas" className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Pesquisar por nome, aldeia ou técnico..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | EcaStatus)}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os estados</SelectItem>
                <SelectItem value="active">{ECA_STATUS_LABELS.active}</SelectItem>
                <SelectItem value="inactive">{ECA_STATUS_LABELS.inactive}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <SchoolGrid
            query={allSchools}
            emptyTitle="Nenhuma escola encontrada"
            emptyDescription="Nenhuma escola corresponde à pesquisa ou ao estado escolhido. Ajuste os filtros e tente novamente."
          />
        </TabsContent>

        {/* Tab 3: Municípios sem escolas */}
        <TabsContent value="sem-escolas">
          {municipalitiesWithout.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="Todos os municípios têm escolas"
              description="Não há municípios sem escolas de campo nesta província."
            />
          ) : (
            <Card className="p-5">
              <h2 className="font-heading font-semibold text-base text-muted-foreground mb-3">
                {municipalitiesWithout.length} município(s) sem escolas de campo
              </h2>
              <div className="flex flex-wrap gap-2">
                {municipalitiesWithout.map((m) => (
                  <Badge key={m.id} variant="outline" className="text-xs text-muted-foreground">
                    {m.name}
                  </Badge>
                ))}
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>
      )}
    </div>
  );
};

export default ProvinciaEscolas;
