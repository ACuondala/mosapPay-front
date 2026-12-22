import { api, API_URL, getToken, type PaginatedResponse } from "./client";
import type { ApiStockMovement, ManualMovementType } from "./stock";
import type {
  ApiProductCategory, ApiSupplier, ApiSupplierPos, ApiSupplierProduct, ApiSupplierStore, PatecImportItem, PatecImportResult,
  PosPayload, ProductPayload, ProductsPage, StorePayload, SupplierListParams,
} from "./suppliers";

/**
 * Portal do fornecedor: a empresa é a da conta autenticada. A conta do
 * fornecedor gere lojas, terminais POS, vendedores, produtos e stock; um
 * vendedor só lê. Produtos de outra empresa respondem 404.
 */

export type PortalRole = "fornecedor" | "vendedor";

/** Turno de caixa com os totais calculados na API (vendas do turno). */
export interface PortalShift {
  id: string;
  estado: "aberto" | "fechado";
  vendedor: { id: string; nome: string | null };
  pos: { id: string; codigo: string | null; nome: string | null } | null;
  loja: string | null;
  aberto_em: string | null;
  fechado_em: string | null;
  fundo_inicial: number;
  valor_contado: number | null;
  nota_abertura: string | null;
  nota_fecho: string | null;
  totais: { vendas: number; total_vendas: number; facturado: number; documentos: number; recebido: number };
}

export interface PortalShiftSummary {
  abertos: number;
  vendas: number;
  total_vendas: number;
  facturado: number;
  recebido: number;
}

export interface PortalMe {
  supplier: ApiSupplier;
  role: PortalRole;
  /** Pode criar e alterar agora (conta do fornecedor e empresa ativa). */
  canManage: boolean;
  /** Porque não pode (empresa pendente/inativa ou conta de vendedor). */
  manageMessage: string | null;
}

export interface ApiSupplierSeller {
  id: string;
  user_id: string;
  name: string;
  email: string;
  store: { id: string; name: string } | null;
  is_active: boolean;
  /** Bloqueado por PINs errados. */
  pin_locked: boolean;
  created_at: string;
}

export interface SellerPayload {
  name?: string;
  /** Só no registo. */
  email?: string;
  store_id?: string | null;
  /** 4 a 6 dígitos; na alteração, só para trocar o PIN. */
  pin?: string;
  /** Só na alteração. */
  is_active?: boolean;
}

export interface PortalPatec {
  id: string;
  code: string;
  name: string;
  cultures: string[] | null;
}

export interface StockMovementPayload {
  type: ManualMovementType;
  /** Entrada/saída: a quantidade; acerto: o stock contado. */
  quantity: number;
  /** Obrigatório na saída e no acerto. */
  reason?: string | null;
}

interface DataEnvelope<T> {
  data: T;
}

const base = "/supplier-portal";

/** Escala de um vendedor num dia (GET/POST/PATCH /supplier-portal/schedules). */
export interface PortalSchedule {
  id: string;
  /** Vendedor (supplier-portal/sellers). */
  seller_id: string | null;
  seller_name: string | null;
  store_id: string | null;
  work_date: string;
  start_time: string;
  end_time: string;
  note: string | null;
  color: string | null;
  /** A API diz se se pode alterar/remover (conta do fornecedor e de hoje em diante). */
  editable: boolean;
}

export interface PortalScheduleCalendar {
  data: PortalSchedule[];
  /** Vendedores ativos que se podem escalar, com a cor sugerida. */
  sellers: { id: string; name: string | null; store_id: string | null; color: string }[];
  stores: { id: string; name: string }[];
  meta: { from: string; to: string; today: string; can_manage: boolean };
}

export interface SchedulePayload {
  seller_id?: string;
  work_date?: string;
  start_time?: string;
  end_time?: string;
  note?: string | null;
  color?: string | null;
}

/** Painel do portal (GET /supplier-portal/dashboard): só a empresa da conta. */
export interface PortalDashboard {
  supplier: { id: string; name: string; status: string };
  products: {
    total: number;
    available: number;
    out_of_stock: number;
    low_stock: number;
    /** Stock × preço dos produtos com stock, em Kz. */
    stock_value: number;
    by_category: { name: string; total: number }[];
  };
  network: Record<"stores" | "pos" | "sellers", { total: number; active: number }>;
  /** Movimentos dos últimos `days` dias. */
  movements: { days: number; total: number; quantity_in: number; quantity_out: number };
  /** Produtos no mínimo ou sem stock (até 8). */
  attention: { id: string; name: string; unit: string; stock: number; min_stock: number }[];
  recent_movements: {
    id: string;
    type: string;
    type_label: string;
    product: string | null;
    unit: string | null;
    quantity: number;
    /** Variação do stock (positiva entra, negativa sai). */
    change: number;
    stock_after: number;
    user: string | null;
    created_at: string | null;
  }[];
}

export interface PortalPosShift {
  id: string;
  status: "aberto" | "fechado";
  pos_id: string | null;
  pos_code: string | null;
  pos_label: string | null;
  opening_amount: number;
  opened_at: string;
  closed_at: string | null;
  /** Fim da escala do vendedor (null = sem escala). */
  schedule_end?: string | null;
  /** A partir desta hora o turno fecha-se sozinho se não houver vendas. */
  auto_close_at?: string | null;
}

export interface PortalPosTerminal {
  id: string;
  pos_code: string;
  label: string | null;
  /** Nome do vendedor que tem o terminal aberto, ou null se está livre. */
  busy_by: string | null;
}

export interface PortalPosSession {
  seller: { id: string; name: string | null; store: { id: string; name: string } | null };
  shift: PortalPosShift | null;
  terminals: PortalPosTerminal[];
}

/** Série de faturação da empresa (código atribuído pela AGT). */
export interface PortalInvoiceSeries {
  id: number;
  supplier_id: string;
  document_type: "FT" | "FR" | "NC" | "RC" | "RG";
  series: string;
  establishment: string;
  fiscal_year: number;
  counter: number;
  first_number: number | null;
  last_number: number | null;
  authorized_quantity: number | null;
  status: string;
  created_at: string | null;
}

export const supplierPortalApi = {
  // ---- Séries de faturação (só o dono) ----
  async invoiceSeries(): Promise<PortalInvoiceSeries[]> {
    return (await api.get<DataEnvelope<PortalInvoiceSeries[]>>(`${base}/invoice-series`)).data;
  },
  async createInvoiceSeries(payload: {
    document_type: PortalInvoiceSeries["document_type"];
    fiscal_year: number;
    establishment: string;
  }): Promise<PortalInvoiceSeries> {
    return (await api.post<DataEnvelope<PortalInvoiceSeries>>(`${base}/invoice-series`, payload)).data;
  },
  async closeInvoiceSeries(id: number): Promise<PortalInvoiceSeries> {
    return (await api.post<DataEnvelope<PortalInvoiceSeries>>(`${base}/invoice-series/${id}/close`)).data;
  },

  // ---- Turno do terminal POS (só vendedores) ----
  async posSession(): Promise<PortalPosSession> {
    return (await api.get<DataEnvelope<PortalPosSession>>(`${base}/pos-session`)).data;
  },
  async openShift(payload: { pos_id: string; opening_amount?: number; note?: string | null }): Promise<PortalPosShift> {
    return (await api.post<DataEnvelope<PortalPosShift>>(`${base}/pos-session/open`, payload)).data;
  },
  /** SIM do agricultor bloqueado: avisa os gestores e fica nas ocorrências. */
  async reportSimBlocked(payload: { farmer_code: string; reason?: string | null }): Promise<{ id: string; recipients: number }> {
    return (await api.post<DataEnvelope<{ id: string; recipients: number }>>(`${base}/pos-session/sim-blocked`, payload)).data;
  },
  async closeShift(payload: { counted_amount?: number; note?: string | null } = {}): Promise<PortalPosShift> {
    return (await api.post<DataEnvelope<PortalPosShift>>(`${base}/pos-session/close`, payload)).data;
  },

  // ---- Escalas ----
  schedules(params: { from: string; to: string; store_id?: string }): Promise<PortalScheduleCalendar> {
    return api.get<PortalScheduleCalendar>(`${base}/schedules`, params);
  },
  async saveSchedule(payload: SchedulePayload, id?: string): Promise<PortalSchedule> {
    const url = `${base}/schedules${id ? `/${id}` : ""}`;
    return (await (id ? api.patch : api.post)<DataEnvelope<PortalSchedule>>(url, payload)).data;
  },
  removeSchedule(id: string): Promise<void> {
    return api.delete(`${base}/schedules/${id}`);
  },

  async dashboard(): Promise<PortalDashboard> {
    return (await api.get<DataEnvelope<PortalDashboard>>(`${base}/dashboard`)).data;
  },

  async me(): Promise<PortalMe> {
    const res = await api.get<DataEnvelope<ApiSupplier> & { meta: { role: PortalRole; can_manage: boolean; manage_message: string | null } }>(`${base}/me`);
    return { supplier: res.data, role: res.meta.role, canManage: res.meta.can_manage, manageMessage: res.meta.manage_message };
  },

  // ---- Perfil da empresa (só o dono altera; nome, NIF, shortcode e município são do backoffice) ----
  async updateProfile(payload: { contact_name?: string | null; email?: string | null; phone?: string | null; address?: string | null }): Promise<ApiSupplier> {
    return (await api.patch<DataEnvelope<ApiSupplier>>(`${base}/me`, payload)).data;
  },
  async uploadLogo(file: Blob, filename = "logo.jpg"): Promise<ApiSupplier> {
    const form = new FormData();
    form.append("file", file, filename);
    return (await api.post<DataEnvelope<ApiSupplier>>(`${base}/me/logo`, form)).data;
  },
  async deleteLogo(): Promise<ApiSupplier> {
    return (await api.delete<DataEnvelope<ApiSupplier>>(`${base}/me/logo`)).data;
  },
  /** Logótipo como blob (o pedido leva o token); null sem logótipo. */
  async logoBlob(): Promise<Blob | null> {
    const token = getToken();
    const res = await fetch(`${API_URL}${base}/me/logo`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? res.blob() : null;
  },

  shifts(params: { status?: "aberto" | "fechado"; store_id?: string; seller_id?: string; page?: number; per_page?: number }): Promise<PaginatedResponse<PortalShift> & { summary: PortalShiftSummary }> {
    return api.get<PaginatedResponse<PortalShift> & { summary: PortalShiftSummary }>(`${base}/turnos`, { ...params });
  },

  /** Fecha um turno que o vendedor esqueceu aberto (só a conta do fornecedor). */
  async closeSellerShift(id: string, nota?: string | null): Promise<{ id: string; estado: string; fechado_em: string | null }> {
    return (await api.post<DataEnvelope<{ id: string; estado: string; fechado_em: string | null }>>(`${base}/turnos/${id}/fechar`, { nota: nota || null })).data;
  },

  async stores(): Promise<ApiSupplierStore[]> {
    return (await api.get<DataEnvelope<ApiSupplierStore[]>>(`${base}/stores`)).data;
  },
  storesPage(params: SupplierListParams): Promise<PaginatedResponse<ApiSupplierStore>> {
    return api.get<PaginatedResponse<ApiSupplierStore>>(`${base}/stores`, { ...params });
  },
  async saveStore(payload: StorePayload, id?: string): Promise<ApiSupplierStore> {
    const url = `${base}/stores${id ? `/${id}` : ""}`;
    return (await (id ? api.patch : api.post)<DataEnvelope<ApiSupplierStore>>(url, payload)).data;
  },
  removeStore(id: string): Promise<void> {
    return api.delete(`${base}/stores/${id}`);
  },

  async pos(): Promise<ApiSupplierPos[]> {
    return (await api.get<DataEnvelope<ApiSupplierPos[]>>(`${base}/pos`)).data;
  },
  posPage(params: SupplierListParams): Promise<PaginatedResponse<ApiSupplierPos>> {
    return api.get<PaginatedResponse<ApiSupplierPos>>(`${base}/pos`, { ...params });
  },
  async savePos(payload: PosPayload, id?: string): Promise<ApiSupplierPos> {
    const url = `${base}/pos${id ? `/${id}` : ""}`;
    return (await (id ? api.patch : api.post)<DataEnvelope<ApiSupplierPos>>(url, payload)).data;
  },
  removePos(id: string): Promise<void> {
    return api.delete(`${base}/pos/${id}`);
  },

  async sellers(): Promise<ApiSupplierSeller[]> {
    return (await api.get<DataEnvelope<ApiSupplierSeller[]>>(`${base}/sellers`)).data;
  },
  sellersPage(params: SupplierListParams): Promise<PaginatedResponse<ApiSupplierSeller>> {
    return api.get<PaginatedResponse<ApiSupplierSeller>>(`${base}/sellers`, { ...params });
  },
  async saveSeller(payload: SellerPayload, id?: string): Promise<ApiSupplierSeller> {
    const url = `${base}/sellers${id ? `/${id}` : ""}`;
    return (await (id ? api.patch : api.post)<DataEnvelope<ApiSupplierSeller>>(url, payload)).data;
  },
  // ---- Catálogo e stock ----
  async categories(): Promise<ApiProductCategory[]> {
    return (await api.get<DataEnvelope<ApiProductCategory[]>>(`${base}/product-categories`)).data;
  },
  async patecs(): Promise<PortalPatec[]> {
    return (await api.get<DataEnvelope<PortalPatec[]>>(`${base}/patecs`)).data;
  },
  /** Itens ativos do PATEC, marcados com os que a empresa já tem. */
  async patecItems(patecId: string): Promise<PatecImportItem[]> {
    return (await api.get<DataEnvelope<{ items: PatecImportItem[] }>>(`${base}/patecs/${patecId}/items`)).data.items;
  },
  async products(): Promise<ApiSupplierProduct[]> {
    return (await api.get<DataEnvelope<ApiSupplierProduct[]>>(`${base}/products`)).data;
  },
  /** Uma página, com o resumo de todos os produtos (avisos de stock e preço). */
  productsPage(params: SupplierListParams): Promise<ProductsPage> {
    return api.get<ProductsPage>(`${base}/products`, { ...params });
  },
  /** O stock não vai aqui: altera-se com movimentos. */
  async saveProduct(payload: Omit<ProductPayload, "stock">, id?: string): Promise<ApiSupplierProduct> {
    const url = `${base}/products${id ? `/${id}` : ""}`;
    return (await (id ? api.patch : api.post)<DataEnvelope<ApiSupplierProduct>>(url, payload)).data;
  },
  removeProduct(id: string): Promise<void> {
    return api.delete(`${base}/products/${id}`);
  },
  /** Cria os produtos (preço 0, indisponíveis) dos itens ainda não importados. */
  importPatec(patecId: string, itemIds: string[]): Promise<PatecImportResult> {
    return api.post<PatecImportResult>(`${base}/products/import-patec`, { patec_id: patecId, item_ids: itemIds });
  },
  movements(productId: string, page = 1): Promise<PaginatedResponse<ApiStockMovement>> {
    return api.get<PaginatedResponse<ApiStockMovement>>(`${base}/products/${productId}/stock-movements`, { page });
  },
  /** A API valida, bloqueia o produto e devolve-o com o stock novo. */
  async move(productId: string, payload: StockMovementPayload): Promise<{ movement: ApiStockMovement; product: ApiSupplierProduct }> {
    const res = await api.post<DataEnvelope<ApiStockMovement> & { meta: { product: ApiSupplierProduct } }>(
      `${base}/products/${productId}/stock-movements`, payload,
    );
    return { movement: res.data, product: res.meta.product };
  },
};
