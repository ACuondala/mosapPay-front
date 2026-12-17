import { api, apiFetch, getToken, type PaginatedResponse } from "./client";

/**
 * Fornecedores (MOSAP3Pay): /api/v1/suppliers. O backoffice aprova, edita e
 * consulta lojas, POS e produtos; quem os cria é o fornecedor, no portal
 * (supplierPortal.ts). Validação, regras e permissões ficam na API.
 */

interface DataEnvelope<T> {
  data: T;
}

/** Mesmas listas que os models da API. */
export const SUPPLIER_STATUSES = ["pendente", "ativo", "inativo"] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];
export const STORE_STATUSES = ["ativo", "inativo"] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];
export const POS_STATUSES = ["ativo", "inativo", "bloqueado"] as const;
export type PosStatus = (typeof POS_STATUSES)[number];
export const PRODUCT_STATUSES = ["disponivel", "reservado", "indisponivel", "descontinuado"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  ativo: "Ativo",
  inativo: "Inativo",
  bloqueado: "Bloqueado",
  disponivel: "Disponível",
  reservado: "Reservado",
  indisponivel: "Indisponível",
  descontinuado: "Descontinuado",
};

/** Códigos de isenção de IVA da AGT (anexo 9.1), os mesmos que a API aceita. */
export const TAX_EXEMPTION_CODES = [
  "M00", "M02", "M04",
  "M10", "M11", "M12", "M13", "M14", "M15", "M16", "M17", "M18", "M19", "M20", "M21", "M22", "M23", "M24",
  "M30", "M31", "M32", "M33", "M34", "M35", "M36", "M37", "M38",
  "M80", "M81", "M82", "M83", "M84", "M85", "M86",
  "M90", "M91", "M92", "M93",
] as const;

interface Ref {
  id: string;
  name: string;
}

export interface ApiSupplierMunicipality extends Ref {
  province_id: string;
  province?: Ref;
}

export interface ApiSupplier {
  id: string;
  name: string;
  /** Pessoa responsável. */
  contact_name: string | null;
  nif: string | null;
  shortcode: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  status: SupplierStatus;
  logo_url: string | null;
  /** Sede. */
  municipality?: ApiSupplierMunicipality;
  /** Cobertura (inclui sempre a província da sede). */
  provinces?: Ref[];
  user?: { id: string; name: string; email: string } | null;
  activated_at: string | null;
  activated_by?: Ref | null;
  deactivated_at: string | null;
  deactivated_by?: Ref | null;
  deactivation_reason: string | null;
  stores_count?: number;
  pos_count?: number;
  products_count?: number;
  created_at: string;
  updated_at: string;
}

export interface SupplierSummary {
  total: number;
  by_status: Record<SupplierStatus, number>;
  stores: number;
  pos: number;
  products: number;
}

export interface SupplierFilters {
  search?: string;
  status?: SupplierStatus;
  province_id?: string;
  page?: number;
  per_page?: number;
}

export interface SupplierPayload {
  name: string;
  contact_name?: string | null;
  municipality_id: string;
  nif?: string | null;
  shortcode?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  /** Cobertura; a província da sede entra sempre. */
  provinces?: string[];
}

export interface ApiSupplierStore {
  id: string;
  supplier_id: string;
  name: string;
  municipality?: ApiSupplierMunicipality;
  address: string | null;
  phone: string | null;
  manager_name: string | null;
  manager_phone: string | null;
  status: StoreStatus;
  pos_count?: number;
  created_at: string;
}

export interface StorePayload {
  name?: string;
  municipality_id?: string;
  address?: string | null;
  phone?: string | null;
  manager_name?: string | null;
  manager_phone?: string | null;
  status?: StoreStatus;
}

export interface ApiSupplierPos {
  id: string;
  supplier_id: string;
  pos_code: string;
  label: string | null;
  location: string | null;
  status: PosStatus;
  store: Ref | null;
  /** Bloqueado por PINs errados até esta hora. */
  pin_locked_until: string | null;
  created_at: string;
}

export interface PosPayload {
  pos_code?: string;
  label?: string | null;
  location?: string | null;
  store_id?: string | null;
  status?: PosStatus;
}

export interface ApiProductCategory {
  id: string;
  code: string;
  name: string;
}

export interface ApiSupplierProduct {
  id: string;
  supplier_id: string;
  category?: ApiProductCategory;
  /** PATEC a que o produto pertence. */
  patec?: { id: string; code: string; name: string; legacy_number?: number | null } | null;
  name: string;
  description: string | null;
  unit: string;
  price: number;
  iva_rate: number;
  tax_exemption_code: string | null;
  stock: number;
  /** Reservado em vendas do POS ainda por pagar. */
  reserved_stock?: number;
  /** Stock que se pode vender: stock − reservado. */
  available_stock?: number;
  min_stock: number;
  /** Stock no ou abaixo do mínimo. */
  low_stock: boolean;
  /** Quantidade máxima por produtor por época, na unidade do produto; null = sem limite. */
  max_per_farmer_per_season: number | null;
  patec_category: string | null;
  patec_number: string | null;
  status: ProductStatus;
  created_at: string;
}

/** Página de uma lista do fornecedor (produtos, lojas, POS, vendedores). */
export interface SupplierListParams {
  page: number;
  per_page?: number;
  search?: string;
}

/** Totais de todos os produtos da empresa (não só da página). */
export interface ProductsSummary {
  total: number;
  low_stock: number;
  out_of_stock: number;
  no_price: number;
  low_products: { id: string; name: string; unit: string; stock: number; min_stock: number }[];
}

export type ProductsPage = PaginatedResponse<ApiSupplierProduct> & { summary: ProductsSummary };

export interface ProductPayload {
  product_category_id?: string;
  patec_id?: string;
  name?: string;
  description?: string | null;
  unit?: string;
  price?: number;
  iva_rate?: number;
  tax_exemption_code?: string | null;
  stock?: number;
  min_stock?: number;
  status?: ProductStatus;
}

export interface PatecImportItem {
  id: string;
  name: string;
  category: string;
  subcategory: string | null;
  unit: string | null;
  /** O fornecedor já tem um produto com este nome. */
  imported: boolean;
}

export interface PatecImportResult {
  data: ApiSupplierProduct[];
  meta: { created: number; skipped: number };
}

/** Registo público (portal do fornecedor): empresa e lojas propostas. */
export interface SupplierRegistrationPayload {
  name: string;
  contact_name: string;
  nif: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  /** Município da sede. */
  municipality_id: string;
  stores: Array<{
    name: string;
    municipality_id: string;
    address?: string | null;
    phone?: string | null;
    manager_name?: string | null;
    manager_phone?: string | null;
  }>;
}

export interface RegistrationLocation {
  id: string;
  name: string;
  municipalities: Array<{ id: string; name: string }>;
}

/** Endpoints públicos (sem sessão) do registo de fornecedores. */
export const supplierRegistrationApi = {
  async locations(): Promise<RegistrationLocation[]> {
    return (await api.get<DataEnvelope<RegistrationLocation[]>>("/supplier-registrations/locations")).data;
  },

  /** Fica pendente, com as lojas inativas, até a equipa MOSAP3 aprovar. */
  register(payload: SupplierRegistrationPayload): Promise<{ message: string; data: { id: string; name: string; status: SupplierStatus } }> {
    return api.post("/supplier-registrations", payload);
  },
};

const base = (supplierId: string) => `/suppliers/${supplierId}`;

export const suppliersApi = {
  list(filters: SupplierFilters): Promise<PaginatedResponse<ApiSupplier>> {
    return api.get<PaginatedResponse<ApiSupplier>>("/suppliers", { ...filters });
  },

  async summary(): Promise<SupplierSummary> {
    return (await api.get<DataEnvelope<SupplierSummary>>("/suppliers/summary")).data;
  },

  async get(id: string): Promise<ApiSupplier> {
    return (await api.get<DataEnvelope<ApiSupplier>>(base(id))).data;
  },

  async create(payload: SupplierPayload): Promise<ApiSupplier> {
    return (await api.post<DataEnvelope<ApiSupplier>>("/suppliers", payload)).data;
  },

  async update(id: string, payload: Partial<SupplierPayload>): Promise<ApiSupplier> {
    return (await api.patch<DataEnvelope<ApiSupplier>>(base(id), payload)).data;
  },

  /** Aprova um pendente ou reativa um inativo. */
  async activate(id: string): Promise<ApiSupplier> {
    return (await api.patch<DataEnvelope<ApiSupplier>>(`${base(id)}/activate`)).data;
  },

  async deactivate(id: string, reason: string): Promise<ApiSupplier> {
    return (await api.patch<DataEnvelope<ApiSupplier>>(`${base(id)}/deactivate`, { reason })).data;
  },

  /** Só sem lojas, POS, vendedores, produtos ou turnos. */
  remove(id: string): Promise<void> {
    return api.delete(base(id));
  },

  /** Conta com o perfil "fornecedor"; o convite segue por e-mail. */
  async createAccount(id: string, email: string): Promise<ApiSupplier> {
    return (await api.post<DataEnvelope<ApiSupplier>>(`${base(id)}/account`, { email })).data;
  },

  async uploadLogo(id: string, file: File): Promise<ApiSupplier> {
    const form = new FormData();
    form.append("file", file);
    return (await apiFetch<DataEnvelope<ApiSupplier>>(`${base(id)}/logo`, { method: "POST", body: form })).data;
  },

  async deleteLogo(id: string): Promise<ApiSupplier> {
    return (await api.delete<DataEnvelope<ApiSupplier>>(`${base(id)}/logo`)).data;
  },

  /** O logótipo exige o token: lido como blob. */
  async fetchLogo(url: string): Promise<Blob | null> {
    const token = getToken();
    const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? res.blob() : null;
  },

  // ---- Lojas ----
  async stores(supplierId: string): Promise<ApiSupplierStore[]> {
    return (await api.get<DataEnvelope<ApiSupplierStore[]>>(`${base(supplierId)}/stores`)).data;
  },

  // ---- Terminais POS ----
  async pos(supplierId: string): Promise<ApiSupplierPos[]> {
    return (await api.get<DataEnvelope<ApiSupplierPos[]>>(`${base(supplierId)}/pos`)).data;
  },

  // ---- Produtos ----
  async categories(): Promise<ApiProductCategory[]> {
    return (await api.get<DataEnvelope<ApiProductCategory[]>>("/product-categories")).data;
  },
  async products(supplierId: string): Promise<ApiSupplierProduct[]> {
    return (await api.get<DataEnvelope<ApiSupplierProduct[]>>(`${base(supplierId)}/products`)).data;
  },

  // ---- Páginas (tabelas) ----
  storesPage(supplierId: string, params: SupplierListParams): Promise<PaginatedResponse<ApiSupplierStore>> {
    return api.get<PaginatedResponse<ApiSupplierStore>>(`${base(supplierId)}/stores`, { ...params });
  },
  posPage(supplierId: string, params: SupplierListParams): Promise<PaginatedResponse<ApiSupplierPos>> {
    return api.get<PaginatedResponse<ApiSupplierPos>>(`${base(supplierId)}/pos`, { ...params });
  },
  /** Limite por produtor/época (só o backoffice; null = sem limite). */
  async setProductLimit(supplierId: string, productId: string, limit: number | null): Promise<ApiSupplierProduct> {
    return (await api.patch<{ data: ApiSupplierProduct }>(`${base(supplierId)}/products/${productId}/limit`, { max_per_farmer_per_season: limit })).data;
  },
  productsPage(supplierId: string, params: SupplierListParams): Promise<ProductsPage> {
    return api.get<ProductsPage>(`${base(supplierId)}/products`, { ...params });
  },
};
