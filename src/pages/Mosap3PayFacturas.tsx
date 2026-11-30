import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerTable, useDebouncedValue } from "@/hooks/useServerTable";
import { Link } from "react-router-dom";
import {
  Receipt,
  Search,
  Eye,
  Printer,
  FileDown,
  Lock,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  ChevronUp,
  ChevronDown,
  Wallet,
  Percent,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EstadoVendaBadge } from "@/features/vendas/EstadoVendaBadge";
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
import { toast } from "sonner";
import {
  api,
  getStoredUser,
  fetchAllApiPages,
} from "@/integrations/api/client";
import {
  InvoicePDF,
  generateFiscalHash,
  buildQRContent,
  mergeInvoiceRecord,
  type InvoiceData,
  type InvoiceRecord,
} from "@/components/InvoicePDF";
import { ErrorState } from "@/components/ui/error-state";
import { usePatecLabel } from "@/hooks/usePatecLabel";

const PAGE_SIZE = 15;

interface Sale {
  id: string;
  sale_code: string;
  invoice_number: string | null;
  invoice_id: string | null;
  supplier_id: string;
  farmer_code: string;
  farmer_name: string;
  patec_number: number | null;
  parcel_size_label: string | null;
  subtotal: number;
  iva_total: number;
  total: number;
  payment_method: string;
  payment_status: string;
  created_at: string;
  invoice?: InvoiceRecord | null;
}

// Notas de Crédito reais (série AGT) — vêm da tabela invoices (document_type
// "NC"), não da antiga tabela local credit_notes, sem nenhuma ligação à AGT.
interface CreditNoteRef {
  id: string;
  document_no: string;
  reference_invoice_id: string | null;
}

interface Supplier {
  id: string;
  name: string;
}

const Mosap3PayFacturas = () => {
  const { labelByLegacy: patecLabel } = usePatecLabel({ activeOnly: false });
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterSupplier, setFilterSupplier] = useState<string>("all");
  const [page, setPage] = useState(1);

  // Sorting state
  const [sortColumn, setSortColumn] = useState<
    "invoice_number" | "farmer_name" | "supplier" | "total" | "created_at"
  >("created_at");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceData, setInvoiceData] = useState<InvoiceData | null>(null);
  const [invoiceHash, setInvoiceHash] = useState("");
  const [invoiceQR, setInvoiceQR] = useState("");

  // ---- Queries ----
  // Um único pedido com per_page:9999 era cortado, em silêncio, para 1000
  // registos pelo servidor (AppliesApiQueryFilters::clampPerPage) — acima
  // disso, tanto a listagem como a exportação CSV ficavam incompletas sem
  // qualquer aviso. fetchAllApiPages pagina de facto até ao fim.
  const invoicesQuery = useQuery({
    queryKey: ["mosap3pay", "facturas"],
    queryFn: async (): Promise<Sale[]> => {
      return fetchAllApiPages<Sale>("/pos-sale", {
        invoice_number_neq: null,
        order_by: "created_at",
        order_dir: "desc",
      });
    },
  });

  const creditNotesQuery = useQuery({
    queryKey: [
      "mosap3pay",
      "facturas-cn-refs",
      (invoicesQuery.data ?? []).length,
    ],
    enabled: (invoicesQuery.data?.length ?? 0) > 0,
    queryFn: async (): Promise<CreditNoteRef[]> => {
      const invoiceIds = (invoicesQuery.data ?? [])
        .map((i) => i.invoice_id)
        .filter((id): id is string => !!id);
      if (invoiceIds.length === 0) return [];
      return fetchAllApiPages<CreditNoteRef>("/invoices", {
        document_type: "NC",
        reference_invoice_id_in: invoiceIds.join(","),
      });
    },
  });

  const suppliersQuery = useQuery({
    queryKey: ["mosap3pay", "facturas-suppliers"],
    queryFn: async (): Promise<Supplier[]> => {
      return fetchAllApiPages<Supplier>("/supplier", {
        order_by: "name",
        order_dir: "asc",
      });
    },
  });

  const invoices = invoicesQuery.data ?? [];
  const creditNotes = creditNotesQuery.data ?? [];
  const suppliers = suppliersQuery.data ?? [];
  const loading = invoicesQuery.isLoading;
  const loadError = invoicesQuery.error
    ? (invoicesQuery.error as Error).message
    : null;

  useEffect(() => {
    if (invoicesQuery.error) toast.error("Erro ao carregar facturas");
  }, [invoicesQuery.error]);

  // Map sale_id -> credit note real (via invoice_id, não pos_sale_id)
  const ncBySaleId = useMemo(() => {
    const byInvoiceId = new Map<string, CreditNoteRef>();
    creditNotes.forEach((cn) => {
      if (cn.reference_invoice_id) byInvoiceId.set(cn.reference_invoice_id, cn);
    });
    const map = new Map<string, CreditNoteRef>();
    invoices.forEach((sale) => {
      const cn = sale.invoice_id ? byInvoiceId.get(sale.invoice_id) : undefined;
      if (cn) map.set(sale.id, cn);
    });
    return map;
  }, [creditNotes, invoices]);

  const supplierName = (id: string) =>
    suppliers.find((s) => s.id === id)?.name || "—";

  // ---- Filters ----
  const years = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((i) =>
      set.add(new Date(i.created_at).getFullYear().toString()),
    );
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [invoices]);

  const filtered = invoices
    .filter((s) => {
      const term = search.toLowerCase();
      const matchSearch =
        !term ||
        (s.invoice_number || "").toLowerCase().includes(term) ||
        s.sale_code.toLowerCase().includes(term) ||
        s.farmer_name.toLowerCase().includes(term) ||
        s.farmer_code.toLowerCase().includes(term);
      const matchStatus =
        filterStatus === "all" || s.payment_status === filterStatus;
      const matchYear =
        filterYear === "all" ||
        new Date(s.created_at).getFullYear().toString() === filterYear;
      const matchSupplier =
        filterSupplier === "all" || s.supplier_id === filterSupplier;
      return matchSearch && matchStatus && matchYear && matchSupplier;
    })
    .sort((a, b) => {
      let comparison = 0;
      switch (sortColumn) {
        case "invoice_number":
          comparison = (a.invoice_number || "").localeCompare(
            b.invoice_number || "",
          );
          break;
        case "farmer_name":
          comparison = a.farmer_name.localeCompare(b.farmer_name);
          break;
        case "supplier":
          comparison = supplierName(a.supplier_id).localeCompare(
            supplierName(b.supplier_id),
          );
          break;
        case "total":
          comparison = Number(a.total) - Number(b.total);
          break;
        case "created_at":
          comparison =
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });

  // Sort handler
  const handleSort = (
    column:
      "invoice_number" | "farmer_name" | "supplier" | "total" | "created_at",
  ) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const SortHeader = ({
    column,
    children,
  }: {
    column:
      "invoice_number" | "farmer_name" | "supplier" | "total" | "created_at";
    children: React.ReactNode;
  }) => (
    <TableHead
      className="cursor-pointer hover:bg-muted/50 transition-colors"
      onClick={() => handleSort(column)}
    >
      <div className="flex items-center gap-1">
        {children}
        {sortColumn === column &&
          (sortDirection === "asc" ? (
            <ChevronUp className="h-3 w-3 text-primary" />
          ) : (
            <ChevronDown className="h-3 w-3 text-primary" />
          ))}
      </div>
    </TableHead>
  );

  // ---- KPIs (filtered) ----
  const totalCount = filtered.length;
  const totalSubtotal = filtered.reduce((s, i) => s + Number(i.subtotal), 0);
  const totalIva = filtered.reduce((s, i) => s + Number(i.iva_total), 0);
  const withNcCount = filtered.filter((i) => ncBySaleId.has(i.id)).length;

  // ---- Pagination ----
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, filterStatus, filterYear, filterSupplier]);

  // ---- Print invoice ----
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

  // A emissão de Notas de Crédito passou a ser exclusiva do portal do
  // fornecedor (FornecedorFacturas.tsx), para as suas próprias facturas —
  // esta página só mostra (via ncBySaleId) se uma factura já tem NC activa.

  const exportCSV = () => {
    if (filtered.length === 0) {
      toast.error("Sem facturas para exportar");
      return;
    }
    const header = [
      "Nº Factura",
      "Código Venda",
      "Data",
      "Produtor",
      "Código Produtor",
      "Fornecedor",
      "Subtotal",
      "IVA",
      "Total",
      "Estado",
      "Nota de Crédito",
    ];
    const rows = filtered.map((s) => [
      s.invoice_number || "",
      s.sale_code,
      new Date(s.created_at).toLocaleDateString("pt-AO"),
      s.farmer_name,
      s.farmer_code,
      supplierName(s.supplier_id),
      Number(s.subtotal).toFixed(2),
      Number(s.iva_total).toFixed(2),
      Number(s.total).toFixed(2),
      s.payment_status,
      ncBySaleId.get(s.id)?.document_no || "",
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `facturas_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exportado");
  };

  // Pendente → Parcial → Concluída (pagamento parcelar); Em atraso; Cancelada.
  const StatusBadge = ({ status }: { status: string }) => (
    <EstadoVendaBadge estado={status} className="text-[10px]" />
  );

  const PaginationControls = () =>
    totalPages > 1 ? (
      <div className="flex items-center justify-between px-4 py-3 border-t">
        <p className="text-xs text-muted-foreground">
          {filtered.length} registos • Página {page}/{totalPages}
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-heading font-bold flex items-center gap-2">
            <Receipt className="h-5 w-5 text-primary" /> Facturas (Série FT)
          </h1>
          <p className="text-muted-foreground text-sm">
            Documentos fiscais emitidos — conformidade AGT
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={exportCSV}>
          <FileDown className="h-4 w-4" /> Exportar CSV
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <Receipt className="h-4 w-4 mx-auto mb-1 text-primary" />
            <p className="text-2xl font-bold">{totalCount}</p>
            <p className="text-xs text-muted-foreground">Total de Facturas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Wallet className="h-4 w-4 mx-auto mb-1 text-success" />
            <p className="text-2xl font-bold">
              {totalSubtotal.toLocaleString("pt-AO")} Kz
            </p>
            <p className="text-xs text-muted-foreground">Receita (Subtotal)</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Percent className="h-4 w-4 mx-auto mb-1 text-info" />
            <p className="text-2xl font-bold">
              {totalIva.toLocaleString("pt-AO")} Kz
            </p>
            <p className="text-xs text-muted-foreground">IVA Liquidado</p>
          </CardContent>
        </Card>
        <Card className={withNcCount > 0 ? "border-warning/30" : undefined}>
          <CardContent className="p-4 text-center">
            <AlertTriangle
              className={`h-4 w-4 mx-auto mb-1 ${withNcCount > 0 ? "text-warning" : "text-muted-foreground"}`}
            />
            <p className="text-2xl font-bold">{withNcCount}</p>
            <p className="text-xs text-muted-foreground">Com NC associada</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar Nº Factura, código, produtor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger>
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os estados</SelectItem>
            <SelectItem value="pago">Concluída</SelectItem>
            <SelectItem value="pendente">Pendente</SelectItem>
            <SelectItem value="parcial">Parcial</SelectItem>
            <SelectItem value="em_atraso">Em atraso</SelectItem>
            <SelectItem value="cancelado">Cancelado</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterYear} onValueChange={setFilterYear}>
          <SelectTrigger>
            <SelectValue placeholder="Ano" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os anos</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={y}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {suppliers.length > 1 && (
          <Select value={filterSupplier} onValueChange={setFilterSupplier}>
            <SelectTrigger className="md:col-span-1">
              <SelectValue placeholder="Fornecedor" />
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
        )}
      </div>

      {/* Table / Cards */}
      {loadError ? (
        <Card>
          <CardContent className="p-6">
            <ErrorState onRetry={() => invoicesQuery.refetch()} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortHeader column="invoice_number">Nº Factura</SortHeader>
                    <SortHeader column="created_at">Data</SortHeader>
                    <SortHeader column="farmer_name">Produtor</SortHeader>
                    <SortHeader column="supplier">Fornecedor</SortHeader>
                    <TableHead className="text-right">Subtotal</TableHead>
                    <TableHead className="text-right">IVA</TableHead>
                    <SortHeader column="total">Total</SortHeader>
                    <TableHead>Estado</TableHead>
                    <TableHead>NC</TableHead>
                    <TableHead className="text-right">Acções</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : paginated.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Nenhuma factura encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginated.map((s) => {
                      const nc = ncBySaleId.get(s.id);
                      return (
                        <TableRow key={s.id}>
                          <TableCell className="font-mono text-xs font-semibold text-primary">
                            <Link
                              to={`/mosap3pay/facturas/${s.id}`}
                              className="hover:underline"
                            >
                              <div className="flex items-center gap-1.5">
                                {nc && (
                                  <span title="Factura com Nota de Crédito activa">
                                    <Lock className="h-3 w-3 text-muted-foreground" />
                                  </span>
                                )}
                                {s.invoice_number}
                              </div>
                              <p className="text-[10px] text-muted-foreground font-normal">
                                {s.sale_code}
                              </p>
                            </Link>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {new Date(s.created_at).toLocaleDateString("pt-AO")}
                          </TableCell>
                          <TableCell>
                            <p className="font-medium text-sm">
                              {s.farmer_name}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {s.farmer_code}
                            </p>
                          </TableCell>
                          <TableCell
                            className="text-sm max-w-[160px] truncate"
                            title={supplierName(s.supplier_id)}
                          >
                            {supplierName(s.supplier_id)}
                          </TableCell>
                          <TableCell className="text-right text-sm">
                            {Number(s.subtotal).toLocaleString("pt-AO")} Kz
                          </TableCell>
                          <TableCell className="text-right text-sm">
                            {Number(s.iva_total).toLocaleString("pt-AO")} Kz
                          </TableCell>
                          <TableCell className="text-right font-bold text-sm">
                            {Number(s.total).toLocaleString("pt-AO")} Kz
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={s.payment_status} />
                          </TableCell>
                          <TableCell>
                            {nc ? (
                              <Link to="/mosap3pay/notas-credito">
                                <Badge
                                  variant="outline"
                                  className="text-[10px] gap-1"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  {nc.document_no}
                                </Badge>
                              </Link>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => openInvoice(s)}
                                title="Imprimir / PDF"
                              >
                                <Printer className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => openInvoice(s)}
                                title="Ver detalhe"
                              >
                                <Eye className="h-3 w-3" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-border">
              {loading ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Carregando...
                </p>
              ) : paginated.length === 0 ? (
                <p className="text-center py-8 text-muted-foreground text-sm">
                  Nenhuma factura encontrada
                </p>
              ) : (
                paginated.map((s) => {
                  const nc = ncBySaleId.get(s.id);
                  return (
                    <div
                      key={s.id}
                      className="p-3 space-y-1.5 cursor-pointer active:bg-muted/50 transition-colors"
                      onClick={() => openInvoice(s)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          {nc && (
                            <span title="Factura com Nota de Crédito activa">
                              <Lock className="h-3 w-3 text-muted-foreground" />
                            </span>
                          )}
                          <span className="font-mono text-xs font-semibold text-primary">
                            {s.invoice_number}
                          </span>
                        </div>
                        <StatusBadge status={s.payment_status} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium truncate">
                          {s.farmer_name}
                        </span>
                        <span className="font-bold text-sm shrink-0">
                          {Number(s.total).toLocaleString("pt-AO")} Kz
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate">
                          {supplierName(s.supplier_id)}
                        </span>
                        <span className="shrink-0">
                          {new Date(s.created_at).toLocaleDateString("pt-AO")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        {nc ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            NC {nc.document_no}
                          </Badge>
                        ) : (
                          <span />
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <PaginationControls />
          </CardContent>
        </Card>
      )}

      {/* Invoice/PDF dialog */}
      <Dialog open={invoiceOpen} onOpenChange={setInvoiceOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" /> Factura{" "}
              {invoiceData?.invoice_number}
            </DialogTitle>
          </DialogHeader>
          {invoiceData && (
            <InvoicePDF data={invoiceData} qrContent={invoiceQR} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayFacturas;
