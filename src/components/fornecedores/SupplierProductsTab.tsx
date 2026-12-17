import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowDownToLine, BadgeDollarSign, Download, Edit2, History, Loader2, MoreHorizontal, Package, Plus,
  Search, Trash2, Gauge,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { UnitSelect } from "@/components/ui/unit-select";
import { formatKz } from "@/lib/numberFormat";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import type { ManualMovementType } from "@/integrations/api/stock";
import {
  PRODUCT_STATUSES,
  STATUS_LABELS,
  TAX_EXEMPTION_CODES,
  type ApiProductCategory,
  type ApiSupplierProduct,
  type PatecImportItem,
  type ProductStatus,
} from "@/integrations/api/suppliers";
import { ConfirmDialog, Field, StatusBadge } from "./shared";
import { formatQty, orNull, toNumber } from "./keys";
import type { CatalogSource, ProductWriter } from "./catalogSource";
import { usePagedList } from "./usePagedList";
import ListPager from "@/components/ListPager";
import StockHistoryDialog from "./StockHistoryDialog";
import StockMovementDialog from "./StockMovementDialog";

const IVA_RATES = ["14", "7", "5", "1", "0"];
/** Constante: um [] novo a cada render reiniciava a seleção sem parar. */
const NO_ITEMS: PatecImportItem[] = [];
const NO_CATEGORIES: ApiProductCategory[] = [];

const empty = {
  product_category_id: "", patec_id: "", name: "", description: "", unit: "un", price: "", iva_rate: "14",
  tax_exemption_code: "", min_stock: "0", status: "disponivel" as ProductStatus,
};


/**
 * catalog: o que o produto é (nome, categoria, PATEC, unidade, limite por
 * época — este só o backoffice define), com editar e eliminar. stock: quantidade, mínimo, preço e estado,
 * com entradas, saídas e mudança de preço. Sem view (backoffice): tudo
 * numa só tabela, só de leitura.
 */
export type ProductsView = "catalog" | "stock";

/**
 * Produtos de um fornecedor. No backoffice só se consultam (e o histórico
 * do stock, se a empresa estiver aprovada); no portal, a conta do
 * fornecedor regista, importa do PATEC, altera e movimenta o stock.
 */
export default function SupplierProductsTab({ source, view }: { source: CatalogSource; view?: ProductsView }) {
  const qc = useQueryClient();
  const writer = source.catalog;
  // Pesquisa e páginas na API; o resumo (avisos) é de todos os produtos.
  const list = usePagedList([...source.key, "products"], source.productsPage);
  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = list.query;
  const filtered = data?.data ?? [];
  const summary = data?.summary;
  const [editing, setEditing] = useState<ApiSupplierProduct | null | undefined>(undefined);
  const [toDelete, setToDelete] = useState<ApiSupplierProduct | null>(null);
  const [moving, setMoving] = useState<{ product: ApiSupplierProduct; type: ManualMovementType } | null>(null);
  const [pricing, setPricing] = useState<ApiSupplierProduct | null>(null);
  const [history, setHistory] = useState<ApiSupplierProduct | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [limiting, setLimiting] = useState<ApiSupplierProduct | null>(null);
  const setLimit = source.setLimit;

  const noPrice = summary?.no_price ?? 0;
  const lowProducts = summary?.low_products ?? [];
  const lowStock = summary?.low_stock ?? 0;
  const showCatalogTools = view !== "stock";
  const showStockAlerts = view !== "catalog";
  const hasActions = !!writer || !!source.movements || !!setLimit;

  const remove = useMutation({
    mutationFn: (p: ApiSupplierProduct) => writer!.removeProduct(p.id),
    onSuccess: () => {
      toast.success("Produto eliminado");
      qc.invalidateQueries({ queryKey: source.key });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
    onSettled: () => setToDelete(null),
  });

  if (isLoading) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (isError) return <ErrorState title="Não foi possível carregar os produtos" description={getErrorMessage(error)} onRetry={() => refetch()} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-72">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={list.search} onChange={(e) => list.setSearch(e.target.value)} placeholder="Procurar produto" className="pl-8" aria-label="Procurar produto" />
        </div>
        {writer && showCatalogTools && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><Download className="mr-1 h-4 w-4" /> Importar do PATEC</Button>
            <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1 h-4 w-4" /> Novo produto</Button>
          </div>
        )}
      </div>

      {source.readOnlyReason && <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">{source.readOnlyReason}</p>}

      {writer && showStockAlerts && noPrice > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning" />
          <span>
            {noPrice} {noPrice === 1 ? "produto está" : "produtos estão"} sem preço. Defina o preço e marque-os como disponíveis para irem à venda.
          </span>
        </div>
      )}
      {writer && showStockAlerts && lowStock > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-destructive" />
          <div className="space-y-1">
            <p>
              {lowStock} {lowStock === 1 ? "produto está" : "produtos estão"} no stock mínimo ou abaixo. Registe uma entrada quando receber mercadoria.
            </p>
            {view === "stock" && (
              <p className="text-xs text-muted-foreground">
                {lowProducts.slice(0, 5).map((p) => `${p.name} (${formatQty(p.stock)} ${p.unit})`).join(" · ")}
                {lowStock > 5 ? ` · e mais ${lowStock - 5}` : ""}
              </p>
            )}
          </div>
        </div>
      )}

      {!data?.meta.total && !list.term ? (
        <EmptyState
          icon={Package}
          title="Sem produtos"
          description={writer ? "Adicione produtos ou importe os itens de um PATEC." : "Os produtos são registados pelo próprio fornecedor, no portal do fornecedor."}
          size="sm"
        />
      ) : view === "catalog" ? (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>PATEC</TableHead>
                <TableHead>Unidade</TableHead>
                <TableHead className="text-right">Limite por época</TableHead>
                {writer && <TableHead className="w-24 text-right">Ações</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.name}</div>
                    {p.description && <div className="max-w-xs truncate text-xs text-muted-foreground">{p.description}</div>}
                  </TableCell>
                  <TableCell className="text-sm">{p.category?.name ?? "—"}</TableCell>
                  <TableCell className="text-sm">
                    {p.patec || p.patec_number ? (
                      <Badge variant="outline" className="font-normal" title={p.patec?.name}>{p.patec?.code ?? p.patec_number}</Badge>
                    ) : "—"}
                    {p.patec?.name && <div className="text-xs text-muted-foreground">{p.patec.name}</div>}
                  </TableCell>
                  <TableCell className="text-sm">{p.unit}</TableCell>
                  <TableCell className="text-right text-sm tabular-nums">
                    {p.max_per_farmer_per_season !== null
                      ? <span title="Quantidade máxima por produtor e época (definida pelo backoffice)">{formatQty(p.max_per_farmer_per_season)} {p.unit}/produtor</span>
                      : <span className="text-muted-foreground">Sem limite</span>}
                    {setLimit && (
                      <Button variant="ghost" size="icon" className="ml-1 h-7 w-7" aria-label={`Limite por época de ${p.name}`} title="Definir limite por época" onClick={() => setLimiting(p)}>
                        <Gauge className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </TableCell>
                  {writer && (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${p.name}`} title="Editar" onClick={() => setEditing(p)}>
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" aria-label={`Eliminar ${p.name}`} title="Eliminar" onClick={() => setToDelete(p)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">Nenhum produto corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      ) : view === "stock" ? (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Em stock</TableHead>
                <TableHead className="text-right">Mínimo</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead>Estado</TableHead>
                {hasActions && <TableHead className="w-16 text-right">Ações</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <TableRow key={p.id} className={p.low_stock ? "bg-destructive/5" : undefined}>
                  <TableCell>
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.unit}</div>
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${p.low_stock ? "font-medium text-destructive" : ""}`}>
                    <span className="inline-flex items-center gap-1">
                      {p.low_stock && <AlertTriangle className="h-3.5 w-3.5" aria-label={p.stock <= 0 ? "Sem stock" : "No stock mínimo"} />}
                      {formatQty(p.stock)} {p.unit}
                    </span>
                    {p.low_stock && <div className="text-[10px] font-normal">{p.stock <= 0 ? "sem stock" : "no mínimo"}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{formatQty(p.min_stock)}</TableCell>
                  <TableCell className={`text-right tabular-nums ${p.price === 0 ? "text-warning" : ""}`}>
                    {formatKz(p.price)}
                    <div className="text-[10px] text-muted-foreground">
                      {p.iva_rate > 0 ? `+ IVA ${p.iva_rate}%` : `Isento ${p.tax_exemption_code ?? ""}`}
                    </div>
                  </TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                  {hasActions && (
                    <TableCell className="text-right">
                      {writer ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Ações de ${p.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setMoving({ product: p, type: "entrada" })}><ArrowDownToLine className="mr-2 h-4 w-4" />Movimentar stock</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setPricing(p)}><BadgeDollarSign className="mr-2 h-4 w-4" />Alterar preço e estado</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setHistory(p)}><History className="mr-2 h-4 w-4" />Histórico</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Histórico de ${p.name}`} title="Histórico" onClick={() => setHistory(p)}>
                          <History className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">Nenhum produto corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead className="hidden md:table-cell">Categoria</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">IVA</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead>Estado</TableHead>
                {hasActions && <TableHead className="w-16 text-right">Ações</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.name}</div>
                    <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                      <span>{p.unit}</span>
                      {(p.patec || p.patec_number) && (
                        <Badge variant="outline" className="h-4 px-1 text-[10px] font-normal" title={p.patec?.name}>{p.patec?.code ?? p.patec_number}</Badge>
                      )}
                      {p.max_per_farmer_per_season !== null && (
                        <span title="Limite por produtor/época (definido pelo backoffice)">máx. {formatQty(p.max_per_farmer_per_season)}/produtor/época</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{p.category?.name ?? "—"}</TableCell>
                  <TableCell className={`text-right tabular-nums ${p.price === 0 ? "text-warning" : ""}`}>{formatKz(p.price)}</TableCell>
                  <TableCell className="text-right text-sm tabular-nums">
                    {p.iva_rate > 0 ? `${p.iva_rate}%` : <span title="Isento">{p.tax_exemption_code ?? "0%"}</span>}
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${p.low_stock ? "font-medium text-destructive" : ""}`}>
                    {formatQty(p.stock)}
                    {p.low_stock && <div className="text-[10px] font-normal">mín. {formatQty(p.min_stock)}</div>}
                  </TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                  {hasActions && (
                    <TableCell className="text-right">
                      {writer ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Ações de ${p.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setMoving({ product: p, type: "entrada" })}><ArrowDownToLine className="mr-2 h-4 w-4" />Movimentar stock</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setHistory(p)}><History className="mr-2 h-4 w-4" />Histórico</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setEditing(p)}><Edit2 className="mr-2 h-4 w-4" />Editar</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setToDelete(p)}><Trash2 className="mr-2 h-4 w-4" />Eliminar</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <div className="flex justify-end gap-1">
                          {setLimit && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Limite por época de ${p.name}`} title="Definir limite por época" onClick={() => setLimiting(p)}>
                              <Gauge className="h-4 w-4" />
                            </Button>
                          )}
                          {source.movements && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Histórico de ${p.name}`} title="Histórico" onClick={() => setHistory(p)}>
                              <History className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">Nenhum produto corresponde à pesquisa.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
          <ListPager meta={data?.meta} onPageChange={list.setPage} loading={isFetching && isPlaceholderData} />
        </div>
      )}

      {setLimit && (
        <SeasonLimitDialog product={limiting} sourceKey={source.key} save={setLimit} onClose={() => setLimiting(null)} />
      )}
      {source.movements && (
        <StockHistoryDialog product={history} queryKey={source.key} fetchPage={source.movements} onClose={() => setHistory(null)} />
      )}
      {writer && (
        <>
          <ProductDialog writer={writer} sourceKey={source.key} product={editing} mode={view === "catalog" ? "catalog" : "full"} onClose={() => setEditing(undefined)} />
          <PriceDialog writer={writer} sourceKey={source.key} product={pricing} onClose={() => setPricing(null)} />
          <PatecImportDialog writer={writer} sourceKey={source.key} open={importOpen} onOpenChange={setImportOpen} />
          <StockMovementDialog
            writer={writer}
            sourceKey={source.key}
            product={moving?.product ?? null}
            initialType={moving?.type}
            onClose={() => setMoving(null)}
          />
          <ConfirmDialog
            open={!!toDelete}
            title="Eliminar o produto?"
            description={toDelete ? `"${toDelete.name}" deixa de estar à venda e é eliminado.` : ""}
            pending={remove.isPending}
            onConfirm={() => toDelete && remove.mutate(toDelete)}
            onCancel={() => setToDelete(null)}
          />
        </>
      )}
    </div>
  );
}

/**
 * mode catalog: ao editar, só os dados do catálogo (o preço, o IVA, o
 * mínimo e o estado mudam-se no separador Stock & Preço). Um produto novo
 * pede sempre tudo: a API exige o preço.
 */
function ProductDialog({ writer, sourceKey, product, mode = "full", onClose }: {
  writer: ProductWriter;
  sourceKey: readonly unknown[];
  product: ApiSupplierProduct | null | undefined;
  mode?: "full" | "catalog";
  onClose: () => void;
}) {
  const catalogOnly = mode === "catalog" && !!product;
  const qc = useQueryClient();
  const open = product !== undefined;
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: categories = NO_CATEGORIES } = useQuery({ queryKey: [...sourceKey, "product-categories"], queryFn: writer.categories, staleTime: 30 * 60_000, enabled: open });
  const { data: activePatecs = [] } = useQuery({ queryKey: [...sourceKey, "patecs"], queryFn: writer.patecs, staleTime: 10 * 60_000, enabled: open });
  // O PATEC de um produto antigo pode já estar inativo: mantém-se na lista.
  const patecs = useMemo(() => {
    const own = product?.patec;
    return own && !activePatecs.some((p) => p.id === own.id) ? [...activePatecs, { ...own, inactive: true }] : activePatecs;
  }, [activePatecs, product]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(product ? {
      product_category_id: product.category?.id ?? "",
      patec_id: product.patec?.id ?? "",
      name: product.name,
      description: product.description ?? "",
      unit: product.unit,
      price: String(product.price),
      iva_rate: String(product.iva_rate),
      tax_exemption_code: product.tax_exemption_code ?? "",
      min_stock: String(product.min_stock),
      status: product.status,
    } : { ...empty, product_category_id: categories[0]?.id ?? "" });
  }, [open, product, categories]);

  const set = (field: keyof typeof empty, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  // O Select do Radix, dentro de um <form>, avisa com "" enquanto a opção
  // ainda não existe (ex.: a lista de PATEC a carregar) e apagava o valor.
  const pick = (field: keyof typeof empty) => (value: string) => {
    if (value) set(field, value);
  };

  const exempt = Number(form.iva_rate) === 0;

  const save = useMutation({
    mutationFn: () => {
      const catalogFields = {
        product_category_id: form.product_category_id,
        patec_id: form.patec_id,
        name: form.name,
        description: orNull(form.description),
        unit: form.unit,
      };
      return writer.saveProduct(catalogOnly ? catalogFields : {
        ...catalogFields,
        price: toNumber(form.price),
        iva_rate: Number(form.iva_rate),
        tax_exemption_code: exempt ? orNull(form.tax_exemption_code) : null,
        min_stock: toNumber(form.min_stock || "0"),
        status: form.status,
      }, product?.id);
    },
    onSuccess: () => {
      toast.success(product ? "Produto atualizado" : "Produto criado");
      qc.invalidateQueries({ queryKey: sourceKey });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const priceInvalid = form.price !== "" && Number.isNaN(toNumber(form.price));
  const pricingOk = catalogOnly || (form.price !== "" && !priceInvalid && (!exempt || !!form.tax_exemption_code));
  const canSave = !!form.name.trim() && !!form.product_category_id && !!form.patec_id && pricingOk && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{product ? "Editar produto" : "Novo produto"}</DialogTitle></DialogHeader>
        <form id="product-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" required error={errors.name} className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={255} />
          </Field>
          <Field label="PATEC" required error={errors.patec_id} className="sm:col-span-2" hint="Pacote tecnológico a que o produto pertence">
            <Select value={form.patec_id} onValueChange={pick("patec_id")}>
              <SelectTrigger><SelectValue placeholder="Selecione o PATEC" /></SelectTrigger>
              <SelectContent>
                {patecs.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code} — {p.name}{"inactive" in p ? " (inativo)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Categoria" required error={errors.product_category_id}>
            <Select value={form.product_category_id} onValueChange={pick("product_category_id")}>
              <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Unidade" required error={errors.unit}>
            <UnitSelect value={form.unit} onChange={(v) => set("unit", v)} />
          </Field>
          {!catalogOnly && (<>
          <Field label="Preço (Kz, sem IVA)" required error={errors.price ?? (priceInvalid ? "Valor inválido" : undefined)}>
            <Input value={form.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" placeholder="25 000,00" />
          </Field>
          <Field label="IVA" error={errors.iva_rate}>
            <Select value={form.iva_rate} onValueChange={pick("iva_rate")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[...new Set([...IVA_RATES, form.iva_rate])].map((r) => (
                  <SelectItem key={r} value={r}>{Number(r) === 0 ? "Isento (0%)" : `${r}%`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {exempt && (
            <Field label="Código de isenção (AGT)" required error={errors.tax_exemption_code} className="sm:col-span-2" hint="Ex.: M10 — bens alimentares; M30 — exportação">
              <Select value={form.tax_exemption_code} onValueChange={pick("tax_exemption_code")}>
                <SelectTrigger><SelectValue placeholder="Selecione o código" /></SelectTrigger>
                <SelectContent>{TAX_EXEMPTION_CODES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          </>)}
          {!catalogOnly && (
          <Field label="Stock mínimo" error={errors.min_stock} hint={product ? "Alerta quando o stock chega aqui" : "O stock começa em 0: registe uma entrada depois de criar o produto."}>
            <Input value={form.min_stock} onChange={(e) => set("min_stock", e.target.value)} inputMode="decimal" />
          </Field>
          )}
          <Field label="Limite por produtor/época" hint="Definido pelo backoffice do MOSAP3.">
            <Input
              value={product?.max_per_farmer_per_season != null ? `${formatQty(product.max_per_farmer_per_season)} ${product.unit}` : "Sem limite"}
              disabled
              readOnly
            />
          </Field>
          {!catalogOnly && (
          <Field label="Estado" error={errors.status}>
            <Select value={form.status} onValueChange={pick("status")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PRODUCT_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          )}
          <Field label="Descrição" error={errors.description} className="sm:col-span-2">
            <Textarea rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="product-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Preço, IVA, stock mínimo e estado (separador Stock & Preço). A API valida
 * o código de isenção com IVA a 0 e gera o alerta se o mínimo subir acima
 * do stock.
 */
function PriceDialog({ writer, sourceKey, product, onClose }: {
  writer: ProductWriter;
  sourceKey: readonly unknown[];
  product: ApiSupplierProduct | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ price: "", iva_rate: "14", tax_exemption_code: "", min_stock: "0", status: "disponivel" as ProductStatus });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!product) return;
    setErrors({});
    setForm({
      price: String(product.price),
      iva_rate: String(product.iva_rate),
      tax_exemption_code: product.tax_exemption_code ?? "",
      min_stock: String(product.min_stock),
      status: product.status,
    });
  }, [product]);

  const set = (field: keyof typeof form, value: string) => {
    if (!value && field !== "price" && field !== "min_stock") return;
    setForm((f) => ({ ...f, [field]: value }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };

  const exempt = Number(form.iva_rate) === 0;
  const priceInvalid = form.price === "" || Number.isNaN(toNumber(form.price)) || toNumber(form.price) < 0;
  const minInvalid = Number.isNaN(toNumber(form.min_stock || "0")) || toNumber(form.min_stock || "0") < 0;

  const save = useMutation({
    mutationFn: () => writer.saveProduct({
      price: toNumber(form.price),
      iva_rate: Number(form.iva_rate),
      tax_exemption_code: exempt ? orNull(form.tax_exemption_code) : null,
      min_stock: toNumber(form.min_stock || "0"),
      status: form.status,
    }, product!.id),
    onSuccess: () => {
      toast.success("Preço e estado atualizados");
      qc.invalidateQueries({ queryKey: sourceKey });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast.error(getErrorMessage(err));
    },
  });

  const canSave = !priceInvalid && !minInvalid && (!exempt || !!form.tax_exemption_code) && !save.isPending;
  const withIva = priceInvalid ? null : toNumber(form.price) * (1 + Number(form.iva_rate) / 100);

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar preço e estado</DialogTitle>
          <DialogDescription>
            {product?.name} · preço atual <span className="font-medium text-foreground">{product ? formatKz(product.price) : ""}</span>
          </DialogDescription>
        </DialogHeader>
        <form id="price-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }}>
          <Field
            label="Preço (Kz, sem IVA)"
            htmlFor="price-value"
            required
            error={errors.price ?? (form.price !== "" && priceInvalid ? "Valor inválido" : undefined)}
            hint={withIva !== null ? `Com IVA: ${formatKz(withIva)}` : undefined}
          >
            <Input id="price-value" value={form.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" autoFocus />
          </Field>
          <Field label="IVA" error={errors.iva_rate}>
            <Select value={form.iva_rate} onValueChange={(v) => set("iva_rate", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[...new Set([...IVA_RATES, form.iva_rate])].map((r) => (
                  <SelectItem key={r} value={r}>{Number(r) === 0 ? "Isento (0%)" : `${r}%`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {exempt && (
            <Field label="Código de isenção (AGT)" required error={errors.tax_exemption_code} className="sm:col-span-2">
              <Select value={form.tax_exemption_code} onValueChange={(v) => set("tax_exemption_code", v)}>
                <SelectTrigger><SelectValue placeholder="Selecione o código" /></SelectTrigger>
                <SelectContent>{TAX_EXEMPTION_CODES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          <Field
            label={`Stock mínimo (${product?.unit ?? ""})`}
            htmlFor="price-min"
            error={errors.min_stock ?? (minInvalid ? "Valor inválido" : undefined)}
            hint="Abaixo deste valor recebe um alerta"
          >
            <Input id="price-min" value={form.min_stock} onChange={(e) => set("min_stock", e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Estado" error={errors.status}>
            <Select value={form.status} onValueChange={(v) => set("status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PRODUCT_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button type="submit" form="price-form" disabled={!canSave}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A API diz que itens o fornecedor já tem e cria os novos (preço 0,
 * indisponíveis até terem preço).
 */
function PatecImportDialog({ writer, sourceKey, open, onOpenChange }: {
  writer: ProductWriter;
  sourceKey: readonly unknown[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [patecId, setPatecId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data: patecs = [] } = useQuery({ queryKey: [...sourceKey, "patecs"], queryFn: writer.patecs, enabled: open, staleTime: 10 * 60_000 });
  const { data: items = NO_ITEMS, isFetching } = useQuery({
    queryKey: [...sourceKey, "patec-items", patecId],
    queryFn: () => writer.patecItems(patecId),
    enabled: open && !!patecId,
  });

  useEffect(() => { if (!open) setPatecId(""); }, [open]);
  useEffect(() => { setSelected(new Set(items.filter((i) => !i.imported).map((i) => i.id))); }, [items]);

  const available = items.filter((i) => !i.imported);
  const allSelected = available.length > 0 && available.every((i) => selected.has(i.id));

  const importMutation = useMutation({
    mutationFn: () => writer.importPatec(patecId, [...selected]),
    onSuccess: ({ meta }) => {
      toast.success(meta.created > 0
        ? `${meta.created} produto(s) importado(s). Defina os preços para os pôr à venda.`
        : "Nenhum produto novo: já tinha estes itens.");
      qc.invalidateQueries({ queryKey: sourceKey });
      onOpenChange(false);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !importMutation.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Importar itens do PATEC</DialogTitle>
          <DialogDescription>Os produtos entram com preço 0 e indisponíveis, até lhes definir o preço.</DialogDescription>
        </DialogHeader>

        <Select value={patecId} onValueChange={setPatecId}>
          <SelectTrigger><SelectValue placeholder="Escolha o PATEC" /></SelectTrigger>
          <SelectContent>{patecs.map((p) => <SelectItem key={p.id} value={p.id}>{p.code} — {p.name}</SelectItem>)}</SelectContent>
        </Select>

        {patecId && (
          <div className="rounded-xl border">
            <label className="flex cursor-pointer items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm font-medium">
              <Checkbox
                checked={allSelected}
                disabled={available.length === 0}
                onCheckedChange={(c) => setSelected(c ? new Set(available.map((i) => i.id)) : new Set())}
              />
              Selecionar todos os novos ({available.length})
              {isFetching && <Loader2 className="ml-auto h-4 w-4 animate-spin" />}
            </label>
            <ul className="max-h-72 divide-y overflow-y-auto">
              {items.map((i) => (
                <li key={i.id}>
                  <label className={`flex items-center gap-2 px-3 py-2 text-sm ${i.imported ? "opacity-60" : "cursor-pointer"}`}>
                    <Checkbox
                      checked={i.imported || selected.has(i.id)}
                      disabled={i.imported}
                      onCheckedChange={() => setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(i.id)) next.delete(i.id);
                        else next.add(i.id);
                        return next;
                      })}
                    />
                    <span className="flex-1 truncate">{i.name}</span>
                    {i.imported
                      ? <Badge variant="secondary" className="text-[10px]">Já existe</Badge>
                      : <span className="text-xs text-muted-foreground">{i.unit ?? "un"}</span>}
                  </label>
                </li>
              ))}
              {!isFetching && items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Este PATEC não tem itens ativos.</li>}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={importMutation.isPending}>Cancelar</Button>
          <Button onClick={() => importMutation.mutate()} disabled={!patecId || selected.size === 0 || importMutation.isPending}>
            {importMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Importar ({selected.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Backoffice: limite por produtor/época de um produto (vazio = sem limite). */
function SeasonLimitDialog({ product, sourceKey, save, onClose }: {
  product: ApiSupplierProduct | null;
  sourceKey: readonly unknown[];
  save: (productId: string, limit: number | null) => Promise<ApiSupplierProduct>;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!product) return;
    setError(undefined);
    setValue(product.max_per_farmer_per_season === null ? "" : String(product.max_per_farmer_per_season));
  }, [product]);

  const trimmed = value.trim();
  const invalid = trimmed !== "" && !(toNumber(trimmed) > 0);

  const mutation = useMutation({
    mutationFn: () => save(product!.id, trimmed ? toNumber(trimmed) : null),
    onSuccess: () => {
      toast.success("Limite por época actualizado");
      qc.invalidateQueries({ queryKey: sourceKey });
      onClose();
    },
    onError: (err) => {
      const fields = getFieldErrors(err);
      setError(fields.max_per_farmer_per_season);
      if (!fields.max_per_farmer_per_season) toast.error(getErrorMessage(err));
    },
  });

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Limite por produtor/época</DialogTitle>
          <DialogDescription>{product?.name} — quantidade máxima que cada produtor compra na época activa.</DialogDescription>
        </DialogHeader>
        <form id="season-limit-form" onSubmit={(e) => { e.preventDefault(); if (!invalid && !mutation.isPending) mutation.mutate(); }}>
          <Field label={`Quantidade (${product?.unit ?? "unidade"})`} error={error ?? (invalid ? "Tem de ser maior que 0" : undefined)} hint="Vazio = sem limite.">
            <Input value={value} onChange={(e) => { setValue(e.target.value); setError(undefined); }} inputMode="decimal" placeholder="Sem limite" autoFocus />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancelar</Button>
          <Button type="submit" form="season-limit-form" disabled={invalid || mutation.isPending}>
            {mutation.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
