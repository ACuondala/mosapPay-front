import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ShoppingCart,
  Search,
  Filter,
  Eye,
  Printer,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { api, fetchAllApiPages } from "@/integrations/api/client";
import {
  InvoicePDF,
  generateFiscalHash,
  buildQRContent,
  mergeInvoiceRecord,
  type InvoiceData,
  type InvoiceRecord,
} from "@/components/InvoicePDF";
import { ErrorState } from "@/components/ui/error-state";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { useServerTableApi } from "@/hooks/useServerTableApi";
import { usePatecLabel } from "@/hooks/usePatecLabel";

interface Sale {
  id: string;
  sale_code: string;
  invoice_number: string | null;
  supplier_id: string;
  farmer_code: string;
  farmer_name: string;
  patec_number: number | null;
  parcel_size: number | null;
  parcel_size_label: string | null;
  subtotal: number;
  iva_total: number;
  total: number;
  payment_method: string;
  payment_status: string;
  unitel_transaction_id: string | null;
  payment_reference: string | null;
  created_at: string;
  invoice?: InvoiceRecord | null;
}

interface SaleItem {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  iva_amount: number;
  line_total: number;
}

const PAGE_SIZE = 15;

const Mosap3PayVendas = () => {
  const { labelByLegacy: patecLabel } = usePatecLabel({ activeOnly: false });
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterSupplier, setFilterSupplier] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceData, setInvoiceData] = useState<InvoiceData | null>(null);
  const [invoiceHash, setInvoiceHash] = useState("");
  const [invoiceQR, setInvoiceQR] = useState("");

  const debSearch = useDebouncedValue(search, 350);
  useEffect(() => {
    setPage(1);
  }, [debSearch, filterStatus, filterSupplier]);

  // Página servida via API Laravel
  const {
    rows: paginated,
    total,
    isLoading: loading,
    isFetching,
    isError,
    refetch,
  } = useServerTableApi<Sale>({
    endpoint: "pos-sale",
    page,
    pageSize: PAGE_SIZE,
    search: debSearch,
    searchColumns: [
      "farmer_name",
      "sale_code",
      "farmer_code",
      "invoice_number",
    ],
    filters: {
      payment_status: filterStatus === "all" ? undefined : filterStatus,
      supplier_id: filterSupplier === "all" ? undefined : filterSupplier,
    },
    sort: "created_at:desc",
  });

  // KPIs agregados no servidor
  const kpisQuery = useQuery({
    queryKey: ["pos_sales_kpis", filterStatus, filterSupplier, debSearch],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await api.post<{ data: any[] }>("/rpc/invoke", {
        name: "pos_sales_kpis",
        params: {
          _status: filterStatus === "all" ? null : filterStatus,
          _search: debSearch || null,
          _invoice_only: false,
          _supplier_id: filterSupplier === "all" ? null : filterSupplier,
          _year: null,
        },
      });
      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return row as {
        total_count: number;
        total_revenue: number;
        paid_count: number;
        pending_total: number;
      };
    },
  });

  // Usada pelo filtro "Fornecedor" acima (não é mais exclusiva do SAF-T,
  // que foi removido — o nome ficou por conveniência da queryKey).
  const suppliersQuery = useQuery({
    queryKey: ["mosap3pay", "vendas-suppliers"],
    queryFn: async () => {
      return fetchAllApiPages<any>("/supplier", {
        order_by: "name",
        order_dir: "asc",
      });
    },
  });

  const suppliers = suppliersQuery.data ?? [];
  const kpis = kpisQuery.data || {
    total_count: 0,
    total_revenue: 0,
    paid_count: 0,
    pending_total: 0,
  };
  const safeTotal = total ?? 0;
  const totalPages = Math.max(1, Math.ceil(safeTotal / PAGE_SIZE));

  useEffect(() => {
    if (isError) toast.error("Erro ao carregar vendas");
  }, [isError]);

  const openDetail = async (sale: Sale) => {
    setSelectedSale(sale);
    const res = await api.get<{ data: SaleItem[] }>("/pos-sale-item", {
      sale_id: sale.id,
    });
    setSaleItems(res.data || []);
  };

  const openInvoice = async (sale: Sale) => {
    const [itemsRes, suppliersRes] = await Promise.all([
      api.get<{ data: any[] }>("/pos-sale-item", { sale_id: sale.id }),
      api.get<{ data: any[] }>("/supplier", {
        id: sale.supplier_id,
        per_page: 1,
      }),
    ]);
    const items = itemsRes.data;
    const supplier = suppliersRes.data?.[0] ?? null;
    const inv: InvoiceData = {
      sale_code: sale.sale_code,
      invoice_number: sale.invoice_number || undefined,
      created_at: sale.created_at,
      farmer_name: sale.farmer_name,
      farmer_code: sale.farmer_code,
      patec_number: sale.patec_number,
      patec_label: sale.patec_number ? patecLabel(sale.patec_number) : null,
      parcel_size_label: sale.parcel_size_label,
      supplier_name: supplier?.name,
      supplier_nif: supplier?.nif,
      subtotal: Number(sale.subtotal),
      iva_total: Number(sale.iva_total),
      total: Number(sale.total),
      payment_method: sale.payment_method,
      payment_status: sale.payment_status,
      items: (items || []).map((i: any) => ({
        product_name: i.product_name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        iva_amount: i.iva_amount,
        line_total: i.line_total,
      })),
    };
    const merged = mergeInvoiceRecord(inv, sale.invoice);
    setInvoiceData(merged);
    const hash = await generateFiscalHash(merged);
    setInvoiceHash(hash);
    setInvoiceQR(buildQRContent(merged, hash));
    setInvoiceOpen(true);
  };

  const PaginationControls = () =>
    totalPages > 1 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t">
        <p className="text-xs text-muted-foreground">
          {safeTotal.toLocaleString("pt-AO")} vendas • Página {page}/
          {totalPages}
          {isFetching && (
            <Loader2 className="h-3 w-3 animate-spin inline ml-2" />
          )}
        </p>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-heading font-bold flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-primary" /> Histórico de
            Vendas
          </h1>
          <p className="text-muted-foreground text-sm">
            Todas as transações MOSAP3Pay
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {(kpis?.total_count ?? 0).toLocaleString("pt-AO")}
            </p>
            <p className="text-xs text-muted-foreground">Total Vendas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">
              {Number(kpis?.total_revenue ?? 0).toLocaleString("pt-AO")} Kz
            </p>
            <p className="text-xs text-muted-foreground">Receita Total</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-success">
              {(kpis?.paid_count ?? 0).toLocaleString("pt-AO")}
            </p>
            <p className="text-xs text-muted-foreground">Pagos</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-warning">
              {Number(kpis?.pending_total ?? 0).toLocaleString("pt-AO")} Kz
            </p>
            <p className="text-xs text-muted-foreground">Pendentes</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por nome, código de venda, factura ou produtor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-[160px]">
            <Filter className="h-4 w-4 mr-2" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="pendente">Pendente</SelectItem>
            <SelectItem value="parcial">Parcial</SelectItem>
            <SelectItem value="em_atraso">Em atraso</SelectItem>
            <SelectItem value="pago">Concluída</SelectItem>
            <SelectItem value="cancelado">Cancelado</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterSupplier} onValueChange={setFilterSupplier}>
          <SelectTrigger className="sm:w-64">
            <SelectValue placeholder="Todos os fornecedores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os fornecedores</SelectItem>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isError ? (
        <Card>
          <CardContent className="p-6">
            <ErrorState onRetry={() => refetch()} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Produtor</TableHead>
                    <TableHead>PATEC</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead className="text-right">Acções</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginated.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Nenhuma venda encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginated.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-mono text-xs">
                          {s.sale_code}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-sm">{s.farmer_name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {s.farmer_code}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            {s.patec_number ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] w-fit"
                              >
                                {patecLabel(s.patec_number)}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                            {s.parcel_size_label && (
                              <span className="text-[10px] text-muted-foreground">
                                Parcela {s.parcel_size_label}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-bold">
                          {Number(s.total).toLocaleString("pt-AO")} Kz
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex flex-col">
                            <span>
                              {s.payment_method === "unitel_money"
                                ? "Unitel Money"
                                : s.payment_method}
                            </span>
                            {s.payment_method === "unitel_money" &&
                              s.payment_status === "pago" &&
                              s.unitel_transaction_id && (
                                <button
                                  type="button"
                                  title="Copiar ID da transação"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(
                                      s.unitel_transaction_id!,
                                    );
                                    toast.success("ID copiado");
                                  }}
                                  className="font-mono text-[10px] text-muted-foreground hover:text-primary text-left truncate max-w-[160px]"
                                >
                                  TX: {s.unitel_transaction_id}
                                </button>
                              )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              s.payment_status === "pago"
                                ? "default"
                                : s.payment_status === "pendente"
                                  ? "secondary"
                                  : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {s.payment_status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(s.created_at).toLocaleDateString("pt-AO")}
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => openDetail(s)}
                          >
                            <Eye className="h-3 w-3 mr-1" /> Ver
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => openInvoice(s)}
                          >
                            <Printer className="h-3 w-3 mr-1" /> Factura
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="md:hidden divide-y divide-border">
              {loading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Carregando...
                </p>
              ) : paginated.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Nenhuma venda encontrada
                </p>
              ) : (
                paginated.map((s) => (
                  <div key={s.id} className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs">{s.sale_code}</span>
                      <Badge
                        variant={
                          s.payment_status === "pago"
                            ? "default"
                            : s.payment_status === "pendente"
                              ? "secondary"
                              : "destructive"
                        }
                        className="text-[10px]"
                      >
                        {s.payment_status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">{s.farmer_name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {s.farmer_code}
                        </p>
                      </div>
                      <span className="font-bold text-sm">
                        {Number(s.total).toLocaleString("pt-AO")} Kz
                      </span>
                    </div>
                    {s.payment_method === "unitel_money" &&
                      s.payment_status === "pago" &&
                      s.unitel_transaction_id && (
                        <p className="font-mono text-[10px] text-muted-foreground truncate">
                          TX: {s.unitel_transaction_id}
                        </p>
                      )}
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {new Date(s.created_at).toLocaleDateString("pt-AO")}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[10px] px-2"
                          onClick={() => openDetail(s)}
                        >
                          Ver
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[10px] px-2"
                          onClick={() => openInvoice(s)}
                        >
                          Factura
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <PaginationControls />
          </CardContent>
        </Card>
      )}

      <Dialog
        open={!!selectedSale}
        onOpenChange={(o) => !o && setSelectedSale(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Venda {selectedSale?.sale_code}</DialogTitle>
          </DialogHeader>
          {selectedSale && (
            <div className="space-y-4">
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="font-medium">{selectedSale.farmer_name}</p>
                <p className="text-xs text-muted-foreground">
                  {selectedSale.farmer_code} •{" "}
                  {selectedSale.patec_number
                    ? patecLabel(selectedSale.patec_number)
                    : "—"}
                  {selectedSale.parcel_size_label &&
                    ` • Parcela ${selectedSale.parcel_size_label}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedSale?.created_at
                    ? new Date(selectedSale.created_at).toLocaleString("pt-AO")
                    : "—"}
                </p>
              </div>
              <div className="space-y-2">
                {saleItems.map((item) => (
                  <div key={item.id} className="flex justify-between text-sm">
                    <div>
                      <span className="font-medium">{item.product_name}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        × {item.quantity}
                      </span>
                    </div>
                    <span>
                      {Number(item.line_total).toLocaleString("pt-AO")} Kz
                    </span>
                  </div>
                ))}
              </div>
              <Separator />
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>
                    {Number(selectedSale.subtotal).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>IVA</span>
                  <span>
                    {Number(selectedSale.iva_total).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between font-bold text-lg">
                  <span>Total</span>
                  <span>
                    {Number(selectedSale.total).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
              </div>
              <div className="flex justify-between items-center">
                <Badge
                  variant={
                    selectedSale.payment_status === "pago"
                      ? "default"
                      : "secondary"
                  }
                >
                  {selectedSale.payment_status}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {selectedSale.payment_method === "unitel_money"
                    ? "Unitel Money"
                    : selectedSale.payment_method}
                </span>
              </div>
              {selectedSale.payment_method === "unitel_money" &&
                selectedSale.payment_status === "pago" &&
                (selectedSale.unitel_transaction_id ||
                  selectedSale.payment_reference) && (
                  <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1 text-xs">
                    <p className="font-semibold uppercase tracking-wider text-[10px] text-muted-foreground">
                      Referência Unitel Money
                    </p>
                    {selectedSale.unitel_transaction_id && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">
                          ID Transação
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              selectedSale.unitel_transaction_id!,
                            );
                            toast.success("ID copiado");
                          }}
                          className="font-mono text-foreground hover:text-primary text-right truncate"
                        >
                          {selectedSale.unitel_transaction_id}
                        </button>
                      </div>
                    )}
                    {selectedSale.payment_reference && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">
                          Referência
                        </span>
                        <span className="font-mono text-foreground truncate">
                          {selectedSale.payment_reference}
                        </span>
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Factura / Recibo</DialogTitle>
          </DialogHeader>
          {invoiceData && (
            <InvoicePDF data={invoiceData} qrContent={invoiceQR} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayVendas;
