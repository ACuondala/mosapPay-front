import { useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Store, Plus, Search, Edit2, Package, Monitor, Trash2, Eye, MapPin, X, CheckCircle, LayoutGrid, List, Filter, ChevronLeft, ChevronRight, Download, ShoppingCart, TrendingUp, Receipt, CalendarClock, BarChart3, KeyRound, Loader2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { formatKz } from "@/lib/numberFormat";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { UnitSelect } from "@/components/ui/unit-select";
import { api, fetchAllApiPages, getErrorMessage } from "@/integrations/api/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useSearchParams } from "react-router-dom";
import StatCard from "@/components/StatCard";
import { motion } from "framer-motion";
import { ErrorState } from "@/components/ui/error-state";
import { usePatecLabel } from "@/hooks/usePatecLabel";
import { useServerTableApi } from "@/hooks/useServerTableApi";
import { useDebouncedValue } from "@/hooks/useServerTable";
import { useProvinceMunicipalities } from "@/hooks/useProvinceMunicipalities";

interface Province {
  id: string;
  name: string;
}

interface Supplier {
  id: string;
  name: string;
  nif: string | null;
  phone: string | null;
  email: string | null;
  province: string | null;
  status: string;
  user_id: string;
  zones?: Province[];
}

interface Product {
  id: string;
  supplier_id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  stock: number;
  patec_number: number | null;
  patec_category: string | null;
  max_per_farmer_per_season: number | null;
  iva_rate: number;
  status: string;
}

interface PosTerminal {
  id: string;
  supplier_id: string;
  pos_code: string;
  label: string | null;
  location: string | null;
  operator_name: string | null;
  status: string;
  store_id: string | null;
  store_name: string | null;
}

interface SupplierStoreRow {
  id: string;
  supplier_id: string;
  name: string;
  address: string | null;
  province: string | null;
  municipality: string | null;
  phone: string | null;
  manager_name: string | null;
  manager_phone: string | null;
  status: string;
}

const Mosap3PayFornecedores = () => {
  const { isAdmin } = useAuth();
  const { patecs: patecCatalog, labelByLegacy: patecLabel } = usePatecLabel({ activeOnly: true });
  const [searchParams] = useSearchParams();
  const initialProvinceParam = searchParams.get("province") || "all";
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null);

  // Province list
  const [selectedZones, setSelectedZones] = useState<string[]>([]);

  // Detail view
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);

  // Product dialog
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Partial<Product>>({});

  // POS dialog
  const [posDialogOpen, setPosDialogOpen] = useState(false);
  const [editPos, setEditPos] = useState<Partial<PosTerminal>>({});

  // Store (loja) dialog
  const [storeDialogOpen, setStoreDialogOpen] = useState(false);
  const [editStore, setEditStore] = useState<Partial<SupplierStoreRow>>({});
  const [storeProvinceId, setStoreProvinceId] = useState<string | undefined>(undefined);
  const { provinces: storeProvinces, municipalities: storeMunicipalities } = useProvinceMunicipalities(storeProvinceId);

  // PATEC import dialog
  const [importPatecOpen, setImportPatecOpen] = useState(false);
  const [importPatecNumber, setImportPatecNumber] = useState<number>(1);
  const [patecItemsList, setPatecItemsList] = useState<{ id: string; name: string; category: string; patec_number: number }[]>([]);
  const [selectedPatecItems, setSelectedPatecItems] = useState<Set<string>>(new Set());
  const [existingPatecNames, setExistingPatecNames] = useState<Set<string>>(new Set());
  const [importingPatec, setImportingPatec] = useState(false);

  // Supplier form
  const [form, setForm] = useState({ name: "", nif: "", phone: "", email: "", province: "" });

  // "Criar conta de acesso" para uma empresa ainda sem utilizador ligado
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [accountForm, setAccountForm] = useState({ email: "" });
  const [creatingAccount, setCreatingAccount] = useState(false);

  // View toggle & filters
  const [viewMode, setViewMode] = useState<string>("grid");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterProvince, setFilterProvince] = useState(initialProvinceParam);
  const [filterZone, setFilterZone] = useState("all");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

  // ---- Queries ----
  const suppliersQuery = useQuery({
    queryKey: ["mosap3pay", "suppliers"],
    queryFn: async () => {
      const [rawSuppliers, zonesData, allProvincesData, prodCountRes, posCountRes] = await Promise.all([
        fetchAllApiPages<Supplier>("/supplier", { order_by: "name", order_dir: "asc" }),
        fetchAllApiPages<any>("/supplier-province", {}),
        fetchAllApiPages<Province>("/province", { order_by: "name", order_dir: "asc" }),
        api.get<{ meta: { total: number } }>("/supplier-product", { per_page: 1 }),
        api.get<{ meta: { total: number } }>("/supplier-po", { per_page: 1 }),
      ]);
      // /supplier-province não devolve a relação province aninhada — junta-se
      // pelo province_id contra a lista completa de províncias já carregada.
      const provinceById = new Map(allProvincesData.map(p => [p.id, p]));
      const zonesMap = new Map<string, Province[]>();
      for (const row of zonesData as any[]) {
        const province = provinceById.get(row.province_id);
        if (!province) continue;
        const sid = row.supplier_id;
        if (!zonesMap.has(sid)) zonesMap.set(sid, []);
        zonesMap.get(sid)!.push(province);
      }
      return {
        suppliers: rawSuppliers.map(s => ({ ...s, zones: zonesMap.get(s.id) || [] })),
        totalProducts: prodCountRes.meta?.total || 0,
        totalPos: posCountRes.meta?.total || 0,
      };
    },
  });

  const provincesQuery = useQuery({
    queryKey: ["provinces", "all"],
    queryFn: async (): Promise<Province[]> => {
      return await fetchAllApiPages<Province>("/province", { order_by: "name", order_dir: "asc" });
    },
  });

  const supplierDetailsQuery = useQuery({
    queryKey: ["mosap3pay", "supplier-details", selectedSupplier?.id],
    enabled: !!selectedSupplier,
    queryFn: async () => {
      const supplierId = selectedSupplier!.id;
      const [prodRes, posRes, storesRes] = await Promise.all([
        api.get<{ data: Product[] }>("/supplier-product", { supplier_id: supplierId, order_by: "name", order_dir: "asc", per_page: 9999 }),
        api.get<{ data: PosTerminal[] }>("/supplier-po", { supplier_id: supplierId, order_by: "pos_code", order_dir: "asc", per_page: 9999 }),
        api.get<{ data: SupplierStoreRow[] }>("/supplier-store", { supplier_id: supplierId, order_by: "name", order_dir: "asc", per_page: 9999 }),
      ]);
      return {
        products: prodRes.data || [],
        posTerminals: posRes.data || [],
        stores: storesRes.data || [],
      };
    },
  });

  const supplierSalesQuery = useQuery({
    queryKey: ["mosap3pay", "supplier-sales-kpi", selectedSupplier?.id],
    enabled: !!selectedSupplier,
    queryFn: async () => {
      // Fonte real das vendas é pos_sales (venda no POS/Kiosk do fornecedor) —
      // farmer_transactions é uma tabela legada/de importação, sempre vazia
      // no fluxo actual, por isso os KPIs ficavam sempre a zero.
      const rows = await fetchAllApiPages<{ total: number | string; created_at: string }>("/pos-sale", { supplier_id: selectedSupplier!.id });
      const totalVendido = rows.reduce((s, r) => s + Number(r.total), 0);
      const numTransacoes = rows.length;
      const ticketMedio = numTransacoes > 0 ? totalVendido / numTransacoes : 0;
      const ultimaVenda = rows.length > 0
        ? rows.reduce((latest, r) => (r.created_at > latest ? r.created_at : latest), rows[0].created_at)
        : null;

      // Monthly trend (last 12 months)
      const monthMap = new Map<string, { valor: number; count: number }>();
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        monthMap.set(key, { valor: 0, count: 0 });
      }
      for (const r of rows) {
        if (!r.created_at) continue;
        const dt = new Date(r.created_at);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        const entry = monthMap.get(key);
        if (entry) {
          entry.valor += Number(r.total);
          entry.count += 1;
        }
      }
      const monthlyTrend = Array.from(monthMap.entries()).map(([key, v]) => {
        const [y, m] = key.split("-");
        const label = new Date(Number(y), Number(m) - 1).toLocaleDateString("pt-AO", { month: "short", year: "2-digit" });
        return { month: label, valor: Math.round(v.valor), vendas: v.count };
      });

      return { totalVendido, numTransacoes, ticketMedio, ultimaVenda, monthlyTrend };
    },
  });

  const suppliers = suppliersQuery.data?.suppliers ?? [];
  const totalProducts = suppliersQuery.data?.totalProducts ?? 0;
  const totalPos = suppliersQuery.data?.totalPos ?? 0;
  const allProvinces = provincesQuery.data ?? [];
  const products = supplierDetailsQuery.data?.products ?? [];
  const posTerminals = supplierDetailsQuery.data?.posTerminals ?? [];
  const stores = supplierDetailsQuery.data?.stores ?? [];
  const loadError = suppliersQuery.error ? (suppliersQuery.error as Error).message : null;

  useEffect(() => {
    if (suppliersQuery.error) toast.error("Erro ao carregar fornecedores");
  }, [suppliersQuery.error]);

  const invalidateSuppliers = () => queryClient.invalidateQueries({ queryKey: ["mosap3pay", "suppliers"] });
  const invalidateDetails = () => {
    if (selectedSupplier) queryClient.invalidateQueries({ queryKey: ["mosap3pay", "supplier-details", selectedSupplier.id] });
  };
  // --- KPI derived values ---
  const activeCount = useMemo(() => suppliers.filter(s => s.status === "Ativo").length, [suppliers]);
  const inactiveCount = useMemo(() => suppliers.filter(s => s.status !== "Ativo").length, [suppliers]);

  // --- Filtering ---
  const debSearch = useDebouncedValue(search, 350);

  // "zones" (área de actuação) só existe via junção supplier_province, feita
  // no fetch completo (suppliersQuery) — usa-se essa junção já em memória
  // para traduzir o filtro de zona num id_in enviado ao back.
  const supplierIdsInZone = useMemo(() => {
    if (filterZone === "all") return undefined;
    return suppliers.filter(s => s.zones?.some(z => z.id === filterZone)).map(s => s.id);
  }, [suppliers, filterZone]);
  const zoneFilterReady = filterZone === "all" || !suppliersQuery.isLoading;
  const zoneHasNoMatches = filterZone !== "all" && zoneFilterReady && (supplierIdsInZone?.length ?? 0) === 0;

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [debSearch, filterStatus, filterProvince, filterZone]);

  const {
    rows: pagedRows,
    total: pagedTotal,
    isLoading: pageQueryLoading,
    isFetching: pageFetching,
  } = useServerTableApi<Supplier>({
    endpoint: "supplier",
    page,
    pageSize: PAGE_SIZE,
    params: {
      status: filterStatus !== "all" ? filterStatus : undefined,
      province: filterProvince !== "all" ? filterProvince : undefined,
      id_in: supplierIdsInZone && supplierIdsInZone.length > 0 ? supplierIdsInZone.join(",") : undefined,
    },
    search: debSearch,
    searchColumns: ["name", "nif"],
    sort: "name:asc",
    enabled: zoneFilterReady && !zoneHasNoMatches,
  });

  // O endpoint /supplier não devolve "zones" — enriquece-se a página actual
  // com a junção já carregada em memória (suppliers, do fetch completo).
  const zonesById = useMemo(() => new Map(suppliers.map(s => [s.id, s.zones ?? []])), [suppliers]);
  const paginated = useMemo(
    () => pagedRows.map(p => ({ ...p, zones: zonesById.get(p.id) ?? [] })),
    [pagedRows, zonesById]
  );
  const filteredTotal = zoneHasNoMatches ? 0 : pagedTotal;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE));
  const pageLoading = !zoneFilterReady || (!zoneHasNoMatches && pageQueryLoading);

  const uniqueProvinceNames = useMemo(() => {
    const set = new Set(suppliers.map(s => s.province).filter(Boolean) as string[]);
    return Array.from(set).sort();
  }, [suppliers]);

  // --- CRUD handlers (unchanged) ---
  const handleSaveSupplier = async () => {
    const name = form.name.trim();
    if (!name) { toast.error("Nome é obrigatório"); return; }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      toast.error("Email inválido");
      return;
    }
    if (form.nif.trim() && !/^[A-Za-z0-9\-/]+$/.test(form.nif.trim())) {
      toast.error("NIF inválido — use apenas letras, números, \"-\" ou \"/\"");
      return;
    }

    let supplierId: string;
    if (editSupplier) {
      try {
        await api.patch("/supplier/" + editSupplier.id, {
          name, nif: form.nif.trim() || null, phone: form.phone.trim() || null,
          email: form.email.trim() || null, province: form.province || null,
        });
      } catch (e) { toast.error(getErrorMessage(e) || "Erro ao atualizar"); return; }
      supplierId = editSupplier.id;
    } else {
      try {
        // Sem user_id: a empresa nasce sem conta de acesso ligada. Uma conta
        // só é criada explicitamente depois, via "Criar conta de acesso"
        // (nunca a do admin que está a preencher este formulário).
        const res = await api.post<{ data: { id: string } }>("/supplier", {
          name, nif: form.nif.trim() || null, phone: form.phone.trim() || null,
          email: form.email.trim() || null, province: form.province || null,
          // Mesmo estado do auto-registo — activação passa sempre pela
          // página "Fornecedores Pendentes" (evita status vazio/NOT NULL).
          status: "Pendente",
        });
        supplierId = res.data.id;
      } catch (e) { toast.error(getErrorMessage(e) || "Erro ao criar fornecedor"); return; }
    }

    try {
      const existingZones = await fetchAllApiPages<{ id: string }>("/supplier-province", { supplier_id: supplierId });
      await Promise.all(existingZones.map(z => api.delete("/supplier-province/" + z.id)));
      await Promise.all(selectedZones.map(pid => api.post("/supplier-province", { supplier_id: supplierId, province_id: pid })));
    } catch {
      toast.error("Fornecedor guardado, mas houve um erro ao actualizar a zona de actuação");
      setDialogOpen(false);
      setEditSupplier(null);
      invalidateSuppliers();
      return;
    }
    toast.success(editSupplier ? "Fornecedor atualizado" : "Fornecedor criado");
    setDialogOpen(false);
    setEditSupplier(null);
    invalidateSuppliers();
  };

  const openEditDialog = (s: Supplier) => {
    setEditSupplier(s);
    setForm({ name: s.name, nif: s.nif || "", phone: s.phone || "", email: s.email || "", province: s.province || "" });
    setSelectedZones(s.zones?.map(z => z.id) || []);
    setDialogOpen(true);
  };

  // Sugere um email a partir do nome da empresa (sem acentos, minúsculas).
  const suggestEmail = (name: string) => {
    const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 40);
    return slug ? `${slug}@fornecedor.mosap3.ao` : "";
  };

  const openAccountDialog = () => {
    if (!selectedSupplier) return;
    if (selectedSupplier.status !== "Ativo") {
      toast.error("A empresa tem de estar Ativa antes de lhe criar uma conta de acesso.");
      return;
    }
    setAccountForm({ email: selectedSupplier.email || suggestEmail(selectedSupplier.name) });
    setAccountDialogOpen(true);
  };

  // Cria um utilizador (papel supplier) via convite por email — sem password
  // à vista do admin, o fornecedor define a sua própria através do link
  // recebido (mesmo mecanismo de AuthService::createUserByAdmin) — e liga-o
  // à empresa já registada.
  const handleCreateAccount = async () => {
    if (!selectedSupplier) return;
    const email = accountForm.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast.error("Email inválido"); return; }
    setCreatingAccount(true);
    try {
      const reg = await api.post<{ user: { id: string } }>("/auth/users", {
        email,
        full_name: selectedSupplier.name,
        role: "supplier",
      });
      const newUserId = reg?.user?.id;
      if (!newUserId) throw new Error("Falha ao criar utilizador");
      await api.patch("/supplier/" + selectedSupplier.id, { user_id: newUserId, email });
      toast.success("Conta criada — enviámos um email a " + email + " com o link para definir a password");
      setSelectedSupplier({ ...selectedSupplier, user_id: newUserId, email });
      setAccountDialogOpen(false);
      invalidateSuppliers();
    } catch (e: any) {
      toast.error("Erro ao criar conta: " + (e?.message || "tente novamente"));
    } finally {
      setCreatingAccount(false);
    }
  };

  const openNewDialog = () => {
    setEditSupplier(null);
    setForm({ name: "", nif: "", phone: "", email: "", province: "" });
    setSelectedZones([]);
    setDialogOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!selectedSupplier || !editProduct.name) return;
    const payload = {
      supplier_id: selectedSupplier.id, name: editProduct.name,
      category: editProduct.category || "insumos", unit: editProduct.unit || "un",
      price: editProduct.price || 0, stock: editProduct.stock || 0,
      patec_number: editProduct.patec_number || null, patec_category: editProduct.patec_category || null,
      iva_rate: editProduct.iva_rate || 14, max_per_farmer_per_season: editProduct.max_per_farmer_per_season || null,
    };
    if (editProduct.id) {
      await api.patch("/supplier-product/" + editProduct.id, payload);
      toast.success("Produto atualizado");
    } else {
      // status é NOT NULL sem valor por defeito no backend — sem isto o produto
      // fica invisível no ecrã de venda (que filtra estritamente status=disponivel).
      await api.post("/supplier-product", { ...payload, status: "disponivel" });
      toast.success("Produto adicionado");
    }
    setProductDialogOpen(false);
    invalidateDetails();
  };

  const handleDeleteProduct = async (id: string) => {
    await api.delete("/supplier-product/" + id);
    toast.success("Produto removido");
    if (selectedSupplier) invalidateDetails();
  };

  const handleSavePos = async () => {
    if (!selectedSupplier || !editPos.pos_code) return;
    const payload = {
      supplier_id: selectedSupplier.id, pos_code: editPos.pos_code,
      label: editPos.label || null, store_id: editPos.store_id || null,
      operator_name: editPos.operator_name || null,
    };
    try {
      if (editPos.id) {
        await api.patch("/supplier-po/" + editPos.id, { ...payload, status: editPos.status || "Ativo" });
        toast.success("Terminal atualizado");
      } else {
        // Terminal criado pelo admin já fica validado.
        await api.post("/supplier-po", { ...payload, status: editPos.status || "Ativo" });
        toast.success("Terminal adicionado");
      }
    } catch {
      toast.error("Erro ao guardar terminal");
      return;
    }
    setPosDialogOpen(false);
    invalidateDetails();
  };

  const handleSaveStore = async () => {
    if (!selectedSupplier || !editStore.name?.trim()) return;
    const payload = {
      supplier_id: selectedSupplier.id,
      name: editStore.name.trim(),
      address: editStore.address || null,
      province: editStore.province || null,
      municipality: editStore.municipality || null,
      phone: editStore.phone || null,
      manager_name: editStore.manager_name || null,
      manager_phone: editStore.manager_phone || null,
    };
    try {
      if (editStore.id) {
        await api.patch("/supplier-store/" + editStore.id, { ...payload, status: editStore.status || "Ativo" });
        toast.success("Loja atualizada");
      } else {
        // Loja criada pelo admin já fica validada.
        await api.post("/supplier-store", { ...payload, status: editStore.status || "Ativo" });
        toast.success("Loja adicionada");
      }
    } catch {
      toast.error("Erro ao guardar loja");
      return;
    }
    setStoreDialogOpen(false);
    invalidateDetails();
  };

  // editStore.province guarda o NOME — resolve o id correspondente assim que
  // as províncias carregam, para alimentar o hook de municípios (que filtra
  // por province_id, não por nome).
  useEffect(() => {
    if (!editStore.province || storeProvinces.length === 0) return;
    const match = storeProvinces.find((p) => p.name === editStore.province);
    if (match && match.id !== storeProvinceId) setStoreProvinceId(match.id);
  }, [editStore.province, storeProvinces, storeProvinceId]);

  const handleStoreProvinceChange = (id: string) => {
    setStoreProvinceId(id);
    const name = storeProvinces.find((p) => p.id === id)?.name ?? "";
    setEditStore((p) => ({ ...p, province: name, municipality: "" }));
  };

  // PATEC import logic
  const openImportPatec = async (patecNum: number) => {
    if (!selectedSupplier) return;
    setImportPatecNumber(patecNum);
    setImportingPatec(false);
    const [itemsRes, existingRes] = await Promise.all([
      api.get<{ data: any[] }>("/patec-item", { patec_number: patecNum, order_by: "name", order_dir: "asc", per_page: 9999 }),
      api.get<{ data: any[] }>("/supplier-product", { supplier_id: selectedSupplier.id, patec_number: patecNum, per_page: 9999 }),
    ]);
    const items = itemsRes.data;
    const existing = existingRes.data;
    setPatecItemsList(items || []);
    const existNames = new Set((existing || []).map((p: any) => p.name.toLowerCase()));
    setExistingPatecNames(existNames);
    const newItems = (items || []).filter(i => !existNames.has(i.name.toLowerCase()));
    setSelectedPatecItems(new Set(newItems.map(i => i.id)));
    setImportPatecOpen(true);
  };

  const categoryMap: Record<string, string> = { "Insumos": "insumos", "Pecuária": "pecuaria", "Serviços": "servicos" };

  const handleImportPatec = async () => {
    if (!selectedSupplier || selectedPatecItems.size === 0) return;
    setImportingPatec(true);
    const toImport = patecItemsList.filter(i => selectedPatecItems.has(i.id) && !existingPatecNames.has(i.name.toLowerCase()));
    if (toImport.length === 0) { toast.info("Nenhum item novo para importar"); setImportingPatec(false); return; }
    const rows = toImport.map(i => ({
      supplier_id: selectedSupplier.id,
      name: i.name,
      patec_number: i.patec_number,
      patec_category: i.category,
      category: categoryMap[i.category] || "insumos",
      price: 0,
      stock: 0,
      unit: "un",
      iva_rate: 14,
      status: "disponivel",
    }));
    try {
      // /supplier-product cria um registo por pedido — enviar um array no
      // corpo do POST criava uma linha vazia em vez de N produtos.
      await Promise.all(rows.map(row => api.post("/supplier-product", row)));
    } catch { toast.error("Erro ao importar"); setImportingPatec(false); return; }
    toast.success(`${toImport.length} produto(s) importado(s) — ${patecLabel(importPatecNumber)}`);
    setImportPatecOpen(false);
    invalidateDetails();
  };

  // ===================== DETAIL VIEW =====================
  if (selectedSupplier) {
    return (
      <div className="space-y-6">
        {/* Enhanced detail header */}
        <Card className="border-none shadow-md bg-gradient-to-r from-primary/5 to-transparent">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedSupplier(null)}>
                  ←
                </Button>
                <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Store className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <h1 className="text-lg md:text-xl font-heading font-bold">{selectedSupplier.name}</h1>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                    <span>NIF: {selectedSupplier.nif || "—"}</span>
                    <span>•</span>
                    <span>{selectedSupplier.phone || "—"}</span>
                    <span>•</span>
                    <span>{selectedSupplier.province || "—"}</span>
                  </div>
                  {selectedSupplier.zones && selectedSupplier.zones.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mt-1.5">
                      <MapPin className="h-3 w-3 text-primary flex-shrink-0" />
                      {selectedSupplier.zones.map(z => (
                        <Badge key={z.id} variant="outline" className="text-[9px] px-1.5 py-0">{z.name}</Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge
                  className={`text-xs px-3 py-1 ${selectedSupplier.status === "Ativo" ? "bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-400 dark:border-emerald-800" : "bg-muted text-muted-foreground"}`}
                  variant="outline"
                >
                  {selectedSupplier.status}
                </Badge>
                {isAdmin && !selectedSupplier.user_id && selectedSupplier.status === "Ativo" && (
                  <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={openAccountDialog}>
                    <KeyRound className="h-3 w-3" /> Criar conta de acesso
                  </Button>
                )}
                {isAdmin && !selectedSupplier.user_id && selectedSupplier.status !== "Ativo" && (
                  <span className="text-[10px] text-muted-foreground">
                    Aprove a empresa para poder criar a conta de acesso
                  </span>
                )}
                {isAdmin && selectedSupplier.user_id && (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <CheckCircle className="h-3 w-3 text-emerald-600" /> Conta de acesso ligada
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Financial KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
          {supplierSalesQuery.isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="p-4"><Skeleton className="h-12 w-full" /></Card>
            ))
          ) : (
            <>
              <StatCard
                title="Total Vendido"
                value={formatKz(supplierSalesQuery.data?.totalVendido ?? 0)}
                icon={TrendingUp}
                iconBg="hsl(142 71% 45%)"
              />
              <StatCard
                title="Nº de Transações"
                value={String(supplierSalesQuery.data?.numTransacoes ?? 0)}
                icon={Receipt}
                iconBg="hsl(262 83% 58%)"
              />
              <StatCard
                title="Ticket Médio"
                value={formatKz(supplierSalesQuery.data?.ticketMedio ?? 0)}
                icon={ShoppingCart}
                iconBg="hsl(25 95% 53%)"
              />
              <StatCard
                title="Última Venda"
                value={
                  supplierSalesQuery.data?.ultimaVenda
                    ? new Date(supplierSalesQuery.data.ultimaVenda).toLocaleDateString("pt-AO")
                    : "Sem vendas"
                }
                icon={CalendarClock}
                iconBg="hsl(var(--primary))"
              />
            </>
          )}
        </div>

        {/* Monthly Sales Chart */}
        {supplierSalesQuery.data?.monthlyTrend && supplierSalesQuery.data.monthlyTrend.some(m => m.valor > 0) && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                Evolução Mensal de Compras
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={supplierSalesQuery.data.monthlyTrend} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                    <YAxis tickFormatter={(v: number) => v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v / 1_000).toFixed(0)}k` : String(v)} tick={{ fontSize: 11 }} className="fill-muted-foreground" width={55} />
                    <Tooltip
                      formatter={(value: number) => [formatKz(value), "Valor"]}
                      labelFormatter={(label: string) => `Mês: ${label}`}
                      contentStyle={{ borderRadius: "8px", border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))" }}
                    />
                    <Bar dataKey="valor" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Valor" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        )}

        <Tabs defaultValue="produtos">
          <TabsList>
            <TabsTrigger value="produtos"><Package className="h-3 w-3 mr-1" /> Produtos ({products.length})</TabsTrigger>
            <TabsTrigger value="lojas"><Store className="h-3 w-3 mr-1" /> Lojas ({stores.length})</TabsTrigger>
            <TabsTrigger value="pos"><Monitor className="h-3 w-3 mr-1" /> Terminais POS ({posTerminals.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="produtos" className="space-y-3">
            <div className="flex justify-end gap-2">
              <Select onValueChange={(v) => openImportPatec(Number(v))}>
                <SelectTrigger className="w-auto h-8 text-xs gap-1">
                  <Download className="h-3 w-3" />
                  <SelectValue placeholder="Importar do PATEC" />
                </SelectTrigger>
                <SelectContent>
                  {patecCatalog.filter((p) => p.legacy_number != null).map((p) => (
                    <SelectItem key={p.id} value={String(p.legacy_number)}>{patecLabel(p.legacy_number!)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" onClick={() => { setEditProduct({}); setProductDialogOpen(true); }}>
                <Plus className="h-3 w-3 mr-1" /> Adicionar Produto
              </Button>
            </div>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Produto</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>Preço</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>PATEC</TableHead>
                      <TableHead>Limite/Época</TableHead>
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {products.length === 0 ? (
                      <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Nenhum produto cadastrado</TableCell></TableRow>
                    ) : products.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{p.category}</Badge></TableCell>
                        <TableCell>{Number(p.price).toLocaleString("pt-AO")} Kz</TableCell>
                        <TableCell>{p.stock} {p.unit}</TableCell>
                        <TableCell>{p.patec_number ? patecLabel(p.patec_number) : "Todos"}</TableCell>
                        <TableCell>{p.max_per_farmer_per_season ?? "Sem limite"}</TableCell>
                        <TableCell className="text-right space-x-1">
                          <Button variant="ghost" size="sm" className="h-7" onClick={() => { setEditProduct(p); setProductDialogOpen(true); }}>
                            <Edit2 className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 text-destructive" onClick={() => handleDeleteProduct(p.id)}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="lojas" className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { setEditStore({}); setStoreProvinceId(undefined); setStoreDialogOpen(true); }}>
                <Plus className="h-3 w-3 mr-1" /> Adicionar Loja
              </Button>
            </div>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Localização</TableHead>
                      <TableHead>Gestor</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stores.length === 0 ? (
                      <TableRow><TableCell colSpan={5} className="text-center py-6 text-muted-foreground">Nenhuma loja cadastrada</TableCell></TableRow>
                    ) : stores.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">{s.name}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{[s.municipality, s.province].filter(Boolean).join(", ") || "—"}</TableCell>
                        <TableCell className="text-sm">{s.manager_name || "—"}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${s.status === "Ativo" ? "bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-400" : s.status === "Pendente" ? "bg-amber-500/15 text-amber-700 border-amber-200 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}
                          >
                            {s.status || "—"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" className="h-7" onClick={() => { setEditStore(s); setStoreProvinceId(undefined); setStoreDialogOpen(true); }}>
                            <Edit2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="pos" className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { setEditPos({}); setPosDialogOpen(true); }}>
                <Plus className="h-3 w-3 mr-1" /> Adicionar Terminal
              </Button>
            </div>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Loja</TableHead>
                      <TableHead>Operador</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acções</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {posTerminals.length === 0 ? (
                      <TableRow><TableCell colSpan={6} className="text-center py-6 text-muted-foreground">Nenhum terminal cadastrado</TableCell></TableRow>
                    ) : posTerminals.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono text-xs">{t.pos_code}</TableCell>
                        <TableCell>{t.label || "—"}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{t.store_name || <span className="text-destructive">Sem loja</span>}</TableCell>
                        <TableCell className="text-sm">{t.operator_name || "—"}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${t.status === "Ativo" ? "bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-400" : t.status === "Pendente" ? "bg-amber-500/15 text-amber-700 border-amber-200 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}
                          >
                            {t.status || "—"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" className="h-7" onClick={() => { setEditPos(t); setPosDialogOpen(true); }}>
                            <Edit2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Product Dialog */}
        <Dialog open={productDialogOpen} onOpenChange={setProductDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editProduct.id ? "Editar" : "Novo"} Produto</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Nome *</Label><Input value={editProduct.name || ""} onChange={(e) => setEditProduct({ ...editProduct, name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Categoria</Label>
                  <Select value={editProduct.category || "insumos"} onValueChange={(v) => setEditProduct({ ...editProduct, category: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="insumos">Insumos</SelectItem>
                      <SelectItem value="pecuaria">Pecuária</SelectItem>
                      <SelectItem value="servicos">Serviços</SelectItem>
                      <SelectItem value="equipamento">Equipamento</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Unidade</Label><UnitSelect value={editProduct.unit || "un"} onChange={(v) => setEditProduct({ ...editProduct, unit: v })} triggerClassName="h-10" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Preço (Kz)</Label><Input type="number" value={editProduct.price || ""} onChange={(e) => setEditProduct({ ...editProduct, price: Number(e.target.value) })} /></div>
                <div><Label>Stock</Label><Input type="number" step="1" min="0" value={editProduct.stock || ""} onChange={(e) => setEditProduct({ ...editProduct, stock: Math.max(0, Math.trunc(Number(e.target.value))) })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>PATEC elegível</Label>
                  <Select value={editProduct.patec_number != null ? String(Math.trunc(Number(editProduct.patec_number))) : "all"} onValueChange={(v) => setEditProduct({ ...editProduct, patec_number: v === "all" ? null : Number(v), patec_category: v === "all" ? null : editProduct.patec_category })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os PATEC</SelectItem>
                      {patecCatalog.filter((p) => p.legacy_number != null).map((p) => (
                        <SelectItem key={p.id} value={String(Math.trunc(Number(p.legacy_number)))}>{patecLabel(p.legacy_number!)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {editProduct.patec_number && (
                  <div>
                    <Label>Categoria PATEC</Label>
                    <Select value={editProduct.patec_category || ""} onValueChange={(v) => setEditProduct({ ...editProduct, patec_category: v || null })}>
                      <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Insumos">Insumos</SelectItem>
                        <SelectItem value="Pecuária">Pecuária</SelectItem>
                        <SelectItem value="Serviços">Serviços</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {!editProduct.patec_number && (
                  <div>
                    <Label>Limite por produtor/época</Label>
                    <Input type="number" step="1" min="1" placeholder="Sem limite" value={editProduct.max_per_farmer_per_season ?? ""} onChange={(e) => setEditProduct({ ...editProduct, max_per_farmer_per_season: e.target.value ? Math.max(1, Math.trunc(Number(e.target.value))) : null })} />
                  </div>
                )}
              </div>
              {editProduct.patec_number && (
                <div>
                  <Label>Limite por produtor/época</Label>
                  <Input type="number" step="1" min="1" placeholder="Sem limite" value={editProduct.max_per_farmer_per_season ?? ""} onChange={(e) => setEditProduct({ ...editProduct, max_per_farmer_per_season: e.target.value ? Math.max(1, Math.trunc(Number(e.target.value))) : null })} />
                </div>
              )}
              <div><Label>IVA (%)</Label><Input type="number" value={editProduct.iva_rate ?? 14} onChange={(e) => setEditProduct({ ...editProduct, iva_rate: Number(e.target.value) })} /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setProductDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSaveProduct} disabled={!editProduct.name}>Guardar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Criar conta de acesso Dialog */}
        <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Criar conta de acesso — {selectedSupplier.name}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Cria um utilizador (perfil Fornecedor) ligado a esta empresa. A empresa recebe um email neste endereço com um link para definir a própria password — nunca a vês nem a defines por ela.
              </p>
              <div>
                <Label>Email de acesso *</Label>
                <Input type="email" value={accountForm.email} onChange={(e) => setAccountForm({ ...accountForm, email: e.target.value })} placeholder="empresa@exemplo.ao" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAccountDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleCreateAccount} disabled={creatingAccount}>
                {creatingAccount ? "A criar…" : "Criar e ligar conta"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* POS Dialog */}
        <Dialog open={posDialogOpen} onOpenChange={setPosDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editPos.id ? "Editar" : "Novo"} Terminal POS</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Código POS *</Label><Input value={editPos.pos_code || ""} onChange={(e) => setEditPos({ ...editPos, pos_code: e.target.value })} placeholder="POS001" /></div>
              <div><Label>Nome/Label</Label><Input value={editPos.label || ""} onChange={(e) => setEditPos({ ...editPos, label: e.target.value })} /></div>
              <div>
                <Label>Loja</Label>
                <Select value={editPos.store_id || ""} onValueChange={(v) => setEditPos({ ...editPos, store_id: v })}>
                  <SelectTrigger><SelectValue placeholder={stores.length === 0 ? "Sem lojas cadastradas" : "Selecionar loja"} /></SelectTrigger>
                  <SelectContent>
                    {stores.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}{s.status !== "Ativo" ? ` (${s.status})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Operador</Label><Input value={editPos.operator_name || ""} onChange={(e) => setEditPos({ ...editPos, operator_name: e.target.value })} /></div>
              <div>
                <Label>Estado</Label>
                <Select value={editPos.status || "Ativo"} onValueChange={(v) => setEditPos({ ...editPos, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                    <SelectItem value="Pendente">Pendente (a aguardar validação)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPosDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSavePos} disabled={!editPos.pos_code}>Guardar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Store (Loja) Dialog */}
        <Dialog open={storeDialogOpen} onOpenChange={setStoreDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editStore.id ? "Editar" : "Nova"} Loja</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Nome *</Label><Input value={editStore.name || ""} onChange={(e) => setEditStore({ ...editStore, name: e.target.value })} placeholder="Ex: Loja Central Huambo" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Província</Label>
                  <Select value={storeProvinceId ?? ""} onValueChange={handleStoreProvinceChange}>
                    <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
                    <SelectContent>
                      {storeProvinces.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Município</Label>
                  <Select value={editStore.municipality || ""} onValueChange={(v) => setEditStore({ ...editStore, municipality: v })} disabled={!editStore.province}>
                    <SelectTrigger><SelectValue placeholder={editStore.province ? "Selecionar" : "Selecione a província"} /></SelectTrigger>
                    <SelectContent>
                      {storeMunicipalities.map((m) => (
                        <SelectItem key={m.id} value={m.name}>{m.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Endereço</Label><Input value={editStore.address || ""} onChange={(e) => setEditStore({ ...editStore, address: e.target.value })} placeholder="Rua, bairro, referência..." /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Nome do Gestor</Label><Input value={editStore.manager_name || ""} onChange={(e) => setEditStore({ ...editStore, manager_name: e.target.value })} /></div>
                <div><Label>Telefone do Gestor</Label><Input value={editStore.manager_phone || ""} onChange={(e) => setEditStore({ ...editStore, manager_phone: e.target.value })} /></div>
              </div>
              <div><Label>Telefone da Loja</Label><Input value={editStore.phone || ""} onChange={(e) => setEditStore({ ...editStore, phone: e.target.value })} /></div>
              <div>
                <Label>Estado</Label>
                <Select value={editStore.status || "Ativo"} onValueChange={(v) => setEditStore({ ...editStore, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                    <SelectItem value="Pendente">Pendente (a aguardar validação)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStoreDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSaveStore} disabled={!editStore.name?.trim()}>Guardar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* PATEC Import Dialog */}
        <Dialog open={importPatecOpen} onOpenChange={setImportPatecOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Download className="h-4 w-4" /> Importar itens — {patecLabel(importPatecNumber)}
              </DialogTitle>
            </DialogHeader>
            {patecItemsList.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Nenhum item definido para este PATEC. Adicione itens na página de Pacotes Tecnológicos.</p>
            ) : (
              <div className="space-y-3 max-h-[50vh] overflow-y-auto">
                {["Insumos", "Pecuária", "Serviços"].map((cat) => {
                  const items = patecItemsList.filter(i => i.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat}>
                      <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">{cat}</p>
                      {items.map((item) => {
                        const alreadyExists = existingPatecNames.has(item.name.toLowerCase());
                        return (
                          <label key={item.id} className={`flex items-center gap-2 py-1.5 px-2 rounded text-sm ${alreadyExists ? "opacity-50" : "hover:bg-muted/50 cursor-pointer"}`}>
                            <Checkbox
                              checked={alreadyExists || selectedPatecItems.has(item.id)}
                              disabled={alreadyExists}
                              onCheckedChange={(checked) => {
                                const next = new Set(selectedPatecItems);
                                if (checked) next.add(item.id); else next.delete(item.id);
                                setSelectedPatecItems(next);
                              }}
                            />
                            <span>{item.name}</span>
                            {alreadyExists && <Badge variant="outline" className="text-[9px] ml-auto">Já existe</Badge>}
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setImportPatecOpen(false)}>Cancelar</Button>
              <Button onClick={handleImportPatec} disabled={importingPatec || selectedPatecItems.size === 0}>
                {importingPatec ? "A importar..." : `Importar (${[...selectedPatecItems].filter(id => !existingPatecNames.has(patecItemsList.find(i => i.id === id)?.name.toLowerCase() || "")).length})`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ===================== LIST VIEW =====================
  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Store className="h-5 w-5 text-primary" /> Fornecedores
          </h1>
          <p className="text-muted-foreground text-sm">Gestão de fornecedores, catálogo e terminais POS</p>
        </div>
        {isAdmin && (
          <Button onClick={openNewDialog}>
            <Plus className="h-4 w-4 mr-2" /> Novo Fornecedor
          </Button>
        )}
      </div>

      {loadError && (
        <Card><CardContent className="p-6"><ErrorState onRetry={() => suppliersQuery.refetch()} /></CardContent></Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <StatCard
          title="Total Fornecedores"
          value={String(suppliers.length)}
          icon={Store}
          iconBg="hsl(var(--primary))"
        />
        <StatCard
          title="Ativos"
          value={String(activeCount)}
          change={inactiveCount > 0 ? `${inactiveCount} inativos` : "Todos ativos"}
          changeType={inactiveCount > 0 ? "neutral" : "positive"}
          icon={CheckCircle}
          iconBg="hsl(142 71% 45%)"
        />
        <StatCard
          title="Total Produtos"
          value={String(totalProducts)}
          icon={Package}
          iconBg="hsl(262 83% 58%)"
        />
        <StatCard
          title="Terminais POS"
          value={String(totalPos)}
          icon={Monitor}
          iconBg="hsl(25 95% 53%)"
        />
      </div>

      {/* Search + Filters + View toggle */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Pesquisar por nome ou NIF..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-[130px] h-9 text-xs">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="Ativo">Ativo</SelectItem>
              <SelectItem value="Inativo">Inativo</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filterProvince} onValueChange={setFilterProvince}>
            <SelectTrigger className="w-[150px] h-9 text-xs">
              <SelectValue placeholder="Província (sede)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas províncias</SelectItem>
              {uniqueProvinceNames.map(p => (
                <SelectItem key={p} value={p}>{p}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filterZone} onValueChange={setFilterZone}>
            <SelectTrigger className="w-[150px] h-9 text-xs">
              <SelectValue placeholder="Zona actuação" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas zonas</SelectItem>
              {allProvinces.map(p => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <ToggleGroup type="single" value={viewMode} onValueChange={(v) => v && setViewMode(v)} className="border rounded-md">
            <ToggleGroupItem value="grid" size="sm" className="h-9 w-9 p-0">
              <LayoutGrid className="h-4 w-4" />
            </ToggleGroupItem>
            <ToggleGroupItem value="table" size="sm" className="h-9 w-9 p-0">
              <List className="h-4 w-4" />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* Content */}
      {pageLoading ? (
        <p className="text-center text-muted-foreground py-8">Carregando...</p>
      ) : filteredTotal === 0 ? (
        <p className="text-center text-muted-foreground py-8">Nenhum fornecedor encontrado</p>
      ) : viewMode === "grid" ? (
        /* ===== GRID VIEW ===== */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginated.map((s, i) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
            >
              <Card className="hover:border-primary/50 transition-all hover:shadow-md cursor-pointer group" onClick={() => setSelectedSupplier(s)}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                        <Store className="h-4 w-4 text-primary" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-sm leading-tight">{s.name}</h3>
                        <p className="text-[11px] text-muted-foreground">{s.province || "Sem província"}</p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${s.status === "Ativo" ? "bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-400 dark:border-emerald-800" : "bg-muted text-muted-foreground"}`}
                    >
                      {s.status}
                    </Badge>
                  </div>

                  <div className="text-xs text-muted-foreground space-y-1 mb-3">
                    <div className="flex justify-between">
                      <span>NIF</span>
                      <span className="font-medium text-foreground">{s.nif || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Telefone</span>
                      <span className="font-medium text-foreground">{s.phone || "—"}</span>
                    </div>
                  </div>

                  {s.zones && s.zones.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mb-3">
                      <MapPin className="h-3 w-3 text-primary flex-shrink-0" />
                      {s.zones.slice(0, 3).map(z => (
                        <Badge key={z.id} variant="outline" className="text-[9px] px-1.5 py-0">{z.name}</Badge>
                      ))}
                      {s.zones.length > 3 && (
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0">+{s.zones.length - 3}</Badge>
                      )}
                    </div>
                  )}

                  <div className="flex gap-2 pt-2 border-t border-border/50">
                    <Button variant="outline" size="sm" className="h-7 text-xs flex-1" onClick={(e) => { e.stopPropagation(); setSelectedSupplier(s); }}>
                      <Eye className="h-3 w-3 mr-1" /> Detalhes
                    </Button>
                    {isAdmin && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={(e) => { e.stopPropagation(); openEditDialog(s); }}>
                        <Edit2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      ) : (
        /* ===== TABLE VIEW ===== */
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>NIF</TableHead>
                  <TableHead className="hidden md:table-cell">Telefone</TableHead>
                  <TableHead className="hidden md:table-cell">Província</TableHead>
                  <TableHead className="hidden lg:table-cell">Zonas</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acções</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map((s) => (
                  <TableRow key={s.id} className="cursor-pointer" onClick={() => setSelectedSupplier(s)}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <div className="h-7 w-7 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <Store className="h-3.5 w-3.5 text-primary" />
                        </div>
                        {s.name}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">{s.nif || "—"}</TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground text-xs">{s.phone || "—"}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs">{s.province || "—"}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <div className="flex gap-1 flex-wrap">
                        {s.zones?.slice(0, 2).map(z => (
                          <Badge key={z.id} variant="outline" className="text-[9px] px-1.5 py-0">{z.name}</Badge>
                        ))}
                        {(s.zones?.length || 0) > 2 && (
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0">+{(s.zones?.length || 0) - 2}</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${s.status === "Ativo" ? "bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-400 dark:border-emerald-800" : "bg-muted text-muted-foreground"}`}
                      >
                        {s.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" className="h-7" onClick={(e) => { e.stopPropagation(); setSelectedSupplier(s); }}>
                          <Eye className="h-3 w-3" />
                        </Button>
                        {isAdmin && (
                          <Button variant="ghost" size="sm" className="h-7" onClick={(e) => { e.stopPropagation(); openEditDialog(s); }}>
                            <Edit2 className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Pagination */}
      {filteredTotal > PAGE_SIZE && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-muted-foreground">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredTotal)} de {filteredTotal.toLocaleString("pt-AO")} fornecedores
            {pageFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
          </p>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
              .reduce<(number | string)[]>((acc, p, idx, arr) => {
                if (idx > 0 && p - (arr[idx - 1] as number) > 1) acc.push("...");
                acc.push(p);
                return acc;
              }, [])
              .map((p, idx) =>
                typeof p === "string" ? (
                  <span key={`ellipsis-${idx}`} className="px-1 text-xs text-muted-foreground">…</span>
                ) : (
                  <Button
                    key={p}
                    variant={p === page ? "default" : "outline"}
                    size="sm"
                    className="h-8 w-8 p-0 text-xs"
                    onClick={() => setPage(p)}
                  >
                    {p}
                  </Button>
                )
              )}
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Supplier Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editSupplier ? "Editar" : "Novo"} Fornecedor</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Nome *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>NIF</Label><Input value={form.nif} onChange={(e) => setForm({ ...form, nif: e.target.value })} /></div>
              <div><Label>Telefone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            </div>
            <div><Label>Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div>
              <Label>Província (sede)</Label>
              <Select value={form.province || "none"} onValueChange={(v) => setForm({ ...form, province: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue placeholder="Selecionar província" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Nenhuma —</SelectItem>
                  {allProvinces.map(p => (
                    <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="flex items-center gap-1 mb-2"><MapPin className="h-3.5 w-3.5" /> Zona de Actuação</Label>
              <div className="border rounded-md p-3 max-h-48 overflow-y-auto space-y-2 bg-background">
                {allProvinces.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Carregando províncias...</p>
                ) : allProvinces.map(p => (
                  <label key={p.id} className="flex items-center gap-2 cursor-pointer text-sm hover:bg-accent/50 rounded px-1 py-0.5">
                    <Checkbox
                      checked={selectedZones.includes(p.id)}
                      onCheckedChange={(checked) => {
                        setSelectedZones(prev =>
                          checked ? [...prev, p.id] : prev.filter(id => id !== p.id)
                        );
                      }}
                    />
                    {p.name}
                  </label>
                ))}
              </div>
              {selectedZones.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {selectedZones.map(zid => {
                    const prov = allProvinces.find(p => p.id === zid);
                    return prov ? (
                      <Badge key={zid} variant="secondary" className="text-[10px] gap-1">
                        {prov.name}
                        <X className="h-3 w-3 cursor-pointer" onClick={() => setSelectedZones(prev => prev.filter(id => id !== zid))} />
                      </Badge>
                    ) : null;
                  })}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveSupplier} disabled={!form.name.trim()}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Mosap3PayFornecedores;
