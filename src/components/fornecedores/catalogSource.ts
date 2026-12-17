import type { PaginatedResponse } from "@/integrations/api/client";
import { stockApi, type ApiStockMovement } from "@/integrations/api/stock";
import {
  suppliersApi, type ApiProductCategory, type ApiSupplierPos, type ApiSupplierProduct, type ApiSupplierStore, type PatecImportItem,
  type PatecImportResult, type PosPayload, type ProductPayload, type ProductsPage, type StorePayload, type SupplierListParams,
} from "@/integrations/api/suppliers";
import {
  supplierPortalApi, type ApiSupplierSeller, type PortalPatec, type SellerPayload, type StockMovementPayload,
} from "@/integrations/api/supplierPortal";
import { SUPPLIERS_KEY } from "./keys";

/**
 * De onde vêm (e para onde vão) as lojas, POS, vendedores e produtos de um
 * fornecedor. No backoffice só se leem (e sem vendedores); no portal, a
 * conta do fornecedor cria e altera. Sem as funções de escrita, os
 * separadores ficam só de leitura; a API volta a verificar tudo.
 */
export interface CatalogSource {
  /** Prefixo das queries, invalidado depois de cada escrita. */
  key: readonly unknown[];
  stores: () => Promise<ApiSupplierStore[]>;
  pos: () => Promise<ApiSupplierPos[]>;
  /** Só no portal: o backoffice não vê os vendedores. */
  sellers?: () => Promise<ApiSupplierSeller[]>;
  products: () => Promise<ApiSupplierProduct[]>;
  /** Páginas das tabelas (pesquisa e paginação na API). As listas inteiras ficam para os selects. */
  storesPage: (params: SupplierListParams) => Promise<PaginatedResponse<ApiSupplierStore>>;
  posPage: (params: SupplierListParams) => Promise<PaginatedResponse<ApiSupplierPos>>;
  sellersPage?: (params: SupplierListParams) => Promise<PaginatedResponse<ApiSupplierSeller>>;
  productsPage: (params: SupplierListParams) => Promise<ProductsPage>;
  /** Histórico de movimentos de um produto. */
  movements?: (productId: string, page: number) => Promise<PaginatedResponse<ApiStockMovement>>;
  saveStore?: (payload: StorePayload, id?: string) => Promise<ApiSupplierStore>;
  removeStore?: (id: string) => Promise<void>;
  savePos?: (payload: PosPayload, id?: string) => Promise<ApiSupplierPos>;
  removePos?: (id: string) => Promise<void>;
  saveSeller?: (payload: SellerPayload, id?: string) => Promise<ApiSupplierSeller>;
  catalog?: ProductWriter;
  /** Só no backoffice (suppliers.update): limite por produtor/época do produto. */
  setLimit?: (productId: string, limit: number | null) => Promise<ApiSupplierProduct>;
  /** Texto que explica porque não se pode registar (ex.: empresa pendente). */
  readOnlyReason?: string | null;
}

/** Escrita do catálogo e do stock (só a conta do fornecedor, no portal). */
export interface ProductWriter {
  categories: () => Promise<ApiProductCategory[]>;
  patecs: () => Promise<PortalPatec[]>;
  patecItems: (patecId: string) => Promise<PatecImportItem[]>;
  saveProduct: (payload: Omit<ProductPayload, "stock">, id?: string) => Promise<ApiSupplierProduct>;
  removeProduct: (id: string) => Promise<void>;
  importPatec: (patecId: string, itemIds: string[]) => Promise<PatecImportResult>;
  move: (productId: string, payload: StockMovementPayload) => Promise<unknown>;
}

export const PORTAL_KEY = ["supplier-portal"] as const;

/**
 * Backoffice: só consulta, sem vendedores, excepto o limite por produtor/época
 * dos produtos (com suppliers.update). O histórico do stock só existe para
 * empresas aprovadas (a API responde 404 às outras).
 */
export function backofficeSource(supplierId: string, approved: boolean, canSetLimit = false): CatalogSource {
  return {
    key: [...SUPPLIERS_KEY, supplierId],
    stores: () => suppliersApi.stores(supplierId),
    pos: () => suppliersApi.pos(supplierId),
    products: () => suppliersApi.products(supplierId),
    storesPage: (params) => suppliersApi.storesPage(supplierId, params),
    posPage: (params) => suppliersApi.posPage(supplierId, params),
    productsPage: (params) => suppliersApi.productsPage(supplierId, params),
    movements: approved ? stockApi.movements : undefined,
    setLimit: canSetLimit ? (productId, limit) => suppliersApi.setProductLimit(supplierId, productId, limit) : undefined,
  };
}

/** Portal: com canManage, a conta do fornecedor escreve. */
export function portalSource(canManage: boolean, readOnlyReason?: string | null): CatalogSource {
  const read: CatalogSource = {
    key: PORTAL_KEY,
    stores: supplierPortalApi.stores,
    pos: supplierPortalApi.pos,
    sellers: supplierPortalApi.sellers,
    products: supplierPortalApi.products,
    storesPage: supplierPortalApi.storesPage,
    posPage: supplierPortalApi.posPage,
    sellersPage: supplierPortalApi.sellersPage,
    productsPage: supplierPortalApi.productsPage,
    movements: supplierPortalApi.movements,
    readOnlyReason: canManage ? null : readOnlyReason,
  };

  return canManage
    ? {
        ...read,
        saveStore: supplierPortalApi.saveStore,
        removeStore: supplierPortalApi.removeStore,
        savePos: supplierPortalApi.savePos,
        removePos: supplierPortalApi.removePos,
        saveSeller: supplierPortalApi.saveSeller,
        catalog: {
          categories: supplierPortalApi.categories,
          patecs: supplierPortalApi.patecs,
          patecItems: supplierPortalApi.patecItems,
          saveProduct: supplierPortalApi.saveProduct,
          removeProduct: supplierPortalApi.removeProduct,
          importPatec: supplierPortalApi.importPatec,
          move: supplierPortalApi.move,
        },
      }
    : read;
}
