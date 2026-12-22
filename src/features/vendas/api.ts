/**
 * Venda com pagamento parcelar (backend: módulo Vendas).
 *
 * O browser só envia produto e quantidade. Preços, totais, saldo, limites
 * (valor por transacção, transacções e valor por dia) e estados são sempre
 * do servidor. Uma venda por pagar expira no prazo e as parcelas são estornadas.
 */
import { ApiError, apiFetch, api } from "@/integrations/api/client";

export type EstadoVenda = "pendente" | "parcial" | "pago" | "expirada" | "cancelada";
export type EstadoPagamento = "pendente" | "em_curso" | "pago" | "falhado" | "expirado";

export interface PagamentoDto {
  referencia: string;
  venda_id: string;
  estado: EstadoPagamento;
  valor: number;
  numero_parcela: number;
  /** Motivo em português (ex.: o produtor cancelou o pedido no telemóvel). */
  mensagem: string | null;
  /** Resultado original da Unitel quando o pagamento falha (ex.: "401901"). */
  codigo_resultado?: string | null;
  /** Texto original da Unitel (ex.: "You have cancelled the request."). */
  detalhe?: string | null;
  transaccao_unitel: string | null;
  /** Estado do estorno, se a venda expirou ou foi cancelada depois de paga. */
  estorno?: string | null;
  criado_em: string | null;
  /** Até quando o servidor espera pela Unitel; depois o pedido expira e pode pedir-se o PIN de novo. */
  expira_em?: string | null;
  concluido_em: string | null;
}

export interface LimitesHoje {
  max_por_transaccao: number;
  max_transaccoes_dia: number;
  usadas_hoje: number;
  restantes_hoje: number;
  valor_maximo_dia?: number;
  valor_usado_hoje?: number;
  valor_restante_hoje?: number;
  dia: string;
}

export interface VendaItemDto {
  produto_id: string;
  nome: string;
  unidade?: string;
  quantidade: number;
  preco_unitario: number;
  iva_taxa: number;
  iva: number;
  total: number;
}

export interface VendaDto {
  id: string;
  codigo: string;
  estado: EstadoVenda;
  estado_rotulo: string;
  fornecedor_id: string;
  produtor: { id?: string; codigo: string; nome: string };
  subtotal: number;
  iva: number;
  total: number;
  pago: number;
  em_divida: number;
  parcelas_pagas: number;
  prazo: string | null;
  produtos_entregues: boolean;
  concluida_em: string | null;
  cancelada_em?: string | null;
  motivo_cancelamento?: string | null;
  factura: { id: string | null; numero: string | null; erro: string | null; estado_agt?: string | null };
  /** FR, ou FT e os recibos (um por dia com parcelas pagas), por ordem de emissão. */
  documentos?: DocumentoVendaDto[];
  plano: {
    aceita_pagamentos: boolean;
    proxima_parcela: number;
    limites_hoje: LimitesHoje;
    pedido_em_curso: PagamentoDto | null;
  };
  pagamentos: PagamentoDto[];
  itens: VendaItemDto[];
  criada_em: string | null;
}

export interface DocumentoVendaDto {
  id: string;
  tipo: "FT" | "FR" | "RC" | "NC" | "RG";
  numero: string;
  data: string;
  valor: number;
  estado_agt: string | null;
}

/** Produtor na pesquisa do POS (telefone já mascarado pelo servidor). */
export interface ProdutorPos {
  id: string;
  codigo: string;
  nome: string;
  telefone: string | null;
  patec: { id: string; codigo: string; nome: string; numero: number | null } | null;
  estado_sim: string | null;
  /** Motivo pelo qual não pode comprar (null = pode). */
  bloqueio: string | null;
  saldo_disponivel: number;
  venda_em_aberto: { id: string | null; codigo: string | null; deste_fornecedor: boolean } | null;
  limites_hoje: LimitesHoje;
}

/** Contexto do produtor no POS (tudo decidido no servidor). */
export interface ContextoProdutorDto {
  produtor: ProdutorPos;
  patec: {
    disponivel: boolean;
    validade: { codigo: string; nome: string; epoca: string; fim: string } | null;
    bloqueio: {
      motivo: string;
      titulo: string;
      mensagem: string;
      dica: string;
      patec: string | null;
      proxima_epoca?: { nome: string; inicio: string };
      ultima_epoca?: { nome: string; fim: string };
    } | null;
  };
  itens_patec: {
    id: string;
    nome: string;
    categoria: string | null;
    quantidade_base: number | null;
    unidade: string | null;
    produto_id: string | null;
    quantidade_recomendada: number;
  }[];
  /** Quantidade já comprada na época, por produto. */
  compras_epoca: Record<string, number>;
  pode_facturar: boolean;
  motivo_sem_factura: string | null;
}

export interface ItemCarrinho {
  product_id: string;
  quantity: number;
}

export interface CotacaoDto {
  subtotal: number;
  iva: number;
  total: number;
  saldo_disponivel: number;
  /** Quanto o produtor pode pagar hoje desta compra; o resto fica para outros dias. */
  pode_pagar_hoje?: number;
  itens: VendaItemDto[];
}

export type EstadoOtp = "enviado" | "verificado" | "usado" | "expirado" | "bloqueado";

export interface OtpDto {
  otp_id: string;
  status: EstadoOtp;
  verified: boolean;
  masked_phone: string | null;
  amount: number;
  expires_at: string;
  attempts_left: number;
  /** Só no envio. */
  sms_sent?: boolean;
  /** Só fora de produção e sem operador de SMS. */
}

export interface FacturaLinhaDto {
  line_number: number;
  description: string;
  unit: string | null;
  quantity: number;
  unit_price_base: number;
  tax_code: string;
  tax_percentage: number;
  tax_exemption_code: string | null;
  tax_contribution: number;
  line_net: number;
  line_gross: number;
}

export interface FacturaDto {
  id: string;
  document_no: string;
  document_type: string;
  document_status: string;
  document_date: string;
  system_entry_date: string;
  sale_id: string;
  sale_code: string;
  supplier: { name: string; nif: string; address: string | null };
  customer: { name: string; tax_id: string; country: string };
  /** Dados do produtor impressos na factura. */
  farmer?: { code: string | null; phone: string | null; patec: string | null };
  subtotal: number;
  vat_amount: number;
  total: number;
  payment_method: string | null;
  /** Recibo (RC): a factura que liquida e o valor recebido. */
  source_document?: { document_no: string; document_date: string | null; amount: number } | null;
  /** NC: documento que credita e motivo. */
  reference_document?: { document_no: string | null; reason: string | null } | null;
  /** FT/FR: NC que a credita, se existir. */
  credit_note?: string | null;
  qr_payload: string | null;
  agt_status: string | null;
  agt_error: string | null;
  lines: FacturaLinhaDto[];
}

/** Resultado de uma sincronização com a AGT. */
export interface SincronizacaoAgtDto {
  enviadas: number;
  aceites: number;
  rejeitadas: number;
  em_processamento: number;
  por_enviar: number;
}

/** Linha do histórico de vendas. */
export interface VendaResumoDto {
  id: string;
  codigo: string;
  estado: EstadoVenda;
  estado_rotulo: string;
  produtor: { id: string; codigo: string; nome: string };
  vendedor: string | null;
  pos: string | null;
  subtotal: number;
  iva: number;
  total: number;
  pago: number;
  em_divida: number;
  parcelas_pagas: number;
  prazo: string | null;
  factura: { id: string; numero: string } | null;
  criada_em: string | null;
  concluida_em: string | null;
}

export interface Pagina<T, S> {
  data: T[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
  summary: S;
}

/** Empresa da venda/documento (só nas listas do backoffice). */
export interface FornecedorRef {
  id: string;
  nome: string | null;
  nif: string | null;
}

export type PaginaVendas = Pagina<VendaResumoDto & { fornecedor?: FornecedorRef }, { vendas: number; em_aberto: number; total: number; pago: number }>;

export type TipoDocumento = "FT" | "FR" | "NC" | "RC" | "RG";

/** Linha da lista de documentos fiscais. */
export interface FacturaResumoDto {
  id: string;
  document_no: string;
  document_type: TipoDocumento;
  document_title: string;
  /** N = normal, A = anulado. */
  document_status: "N" | "A";
  document_date: string;
  sale_id: string;
  sale_code: string;
  supplier?: { id: string; name: string; nif: string };
  customer: { name: string; tax_id: string };
  subtotal: number;
  vat_amount: number;
  total: number;
  agt_status: string | null;
  agt_error: string | null;
  /** RC: factura que liquida; NC: documento que credita. */
  referencia?: string | null;
  /** FT/FR: NC que a credita, se existir. */
  nota_credito?: string | null;
  created_at: string;
}

export type PaginaFacturas = Pagina<FacturaResumoDto, { documentos: number; liquido: number; iva: number; total: number }>;

/** Erro de negócio da API com o código estável (ex.: "limite_diario"). */
export class VendaError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly codigo: string | null,
  ) {
    super(message);
  }
}

function comoVendaError(e: unknown): VendaError {
  if (e instanceof ApiError) {
    const body = e.body as { message?: string; errors?: Record<string, string[]> } | undefined;
    const codigo = body?.errors?.codigo?.[0] ?? null;
    const campo = body?.errors && !codigo ? Object.values(body.errors)[0]?.[0] : undefined;
    return new VendaError(campo ?? body?.message ?? e.message, e.status, codigo);
  }
  return new VendaError(e instanceof Error ? e.message : "Erro desconhecido", 0, null);
}

async function chamar<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw comoVendaError(e);
  }
}

/** Relatório por vendedor (portal do fornecedor), agregado na API. */
export interface RelatorioVendedoresDto {
  periodo: { de: string; ate: string };
  totais: { vendedores: number; vendas: number; total: number };
  por_vendedor: { vendedor_id: string | null; vendedor: string; vendas: number; total: number }[];
  por_dia: { dia: string; vendedor_id: string | null; vendedor: string; vendas: number; total: number }[];
}

/** Painel de vendas do backoffice, agregado na API. */
export interface PainelVendasDto {
  periodo: { de: string; ate: string };
  kpis: { vendas: number; total: number; iva: number; subtotal: number; ticket_medio: number };
  diario: { dia: string; vendas: number; total: number; iva: number }[];
  top_produtos: { nome: string; unidade: string; quantidade: number; receita: number }[];
  fornecedores: { id: string; nome: string; vendas: number; total: number }[];
}

export const vendasApi = {
  /** Só a conta do fornecedor. Sem estado: pendentes, parciais e pagas. */
  relatorioVendedores(params: { de: string; ate: string; vendedor?: string; estado?: string }): Promise<RelatorioVendedoresDto> {
    return chamar(() => api.get<{ data: RelatorioVendedoresDto }>("/vendas/relatorio/vendedores", params)).then((r) => r.data);
  },

  /** Pesquisa por código, BI, telefone ou nome (mín. 3 caracteres). */
  produtores(search: string): Promise<ProdutorPos[]> {
    return chamar(() => api.get<{ data: ProdutorPos[] }>("/vendas/produtores", { search })).then((r) => r.data);
  },

  /** PATEC (disponibilidade), itens do PATEC ligados aos produtos e compras da época. */
  contexto(farmerId: string): Promise<ContextoProdutorDto> {
    return chamar(() => api.get<{ data: ContextoProdutorDto }>(`/vendas/produtores/${farmerId}/contexto`)).then((r) => r.data);
  },

  /** Valida o carrinho e devolve os totais calculados pelo servidor. Não grava nada. */
  cotacao(farmerId: string, items: ItemCarrinho[]): Promise<CotacaoDto> {
    return chamar(() => api.post<{ data: CotacaoDto }>("/vendas/cotacao", { farmer_id: farmerId, items })).then(
      (r) => r.data,
    );
  },

  /** Envia o código de confirmação ao telemóvel do produtor, para o total do carrinho. */
  enviarOtp(farmerId: string, items: ItemCarrinho[]): Promise<OtpDto> {
    return chamar(() => api.post<{ data: OtpDto }>("/pos-otps", { farmer_id: farmerId, items })).then((r) => r.data);
  },

  verificarOtp(otpId: string, code: string): Promise<OtpDto> {
    return chamar(() => api.post<{ data: OtpDto }>(`/pos-otps/${otpId}/verify`, { code })).then((r) => r.data);
  },

  estadoOtp(otpId: string): Promise<OtpDto> {
    return chamar(() => api.get<{ data: OtpDto }>(`/pos-otps/${otpId}`)).then((r) => r.data);
  },

  /** Cria a venda com um código já verificado; o stock fica reservado até ser paga. */
  criar(input: { farmer_id: string; items: ItemCarrinho[]; otp_id: string }): Promise<VendaDto> {
    return chamar(() => api.post<{ data: VendaDto }>("/vendas", input)).then((r) => r.data);
  },

  obter(id: string): Promise<VendaDto> {
    return chamar(() => api.get<{ data: VendaDto }>(`/vendas/${id}`)).then((r) => r.data);
  },

  /** Venda em aberto do produtor (código ou id), para continuar a pagar. */
  emAberto(farmer: string): Promise<{
    data: VendaDto | null;
    existe_noutro_fornecedor?: boolean;
    limites_hoje?: LimitesHoje;
  }> {
    return chamar(() => api.get(`/vendas/em-aberto/${encodeURIComponent(farmer)}`));
  },

  /**
   * Pede o PIN da próxima parcela. Sem valor, o servidor usa o máximo
   * permitido. A chave de idempotência evita um segundo PIN se o pedido for
   * repetido (duplo clique, rede instável).
   */
  pedirParcela(vendaId: string, chave: string, valor?: number): Promise<{ pagamento: PagamentoDto; venda: VendaDto }> {
    return chamar(() =>
      apiFetch(`/vendas/${vendaId}/pagamentos`, {
        method: "POST",
        headers: { "Idempotency-Key": chave },
        body: JSON.stringify(valor ? { valor } : {}),
      }),
    );
  },

  estadoPagamento(vendaId: string, referencia: string): Promise<{ pagamento: PagamentoDto; venda: VendaDto }> {
    return chamar(() => api.get(`/vendas/${vendaId}/pagamentos/${encodeURIComponent(referencia)}`));
  },

  /** Liberta o stock reservado; parcelas já pagas são estornadas. */
  cancelar(vendaId: string, motivo: string): Promise<VendaDto> {
    return chamar(() => api.post<{ data: VendaDto }>(`/vendas/${vendaId}/cancelar`, { motivo })).then((r) => r.data);
  },

  /** Histórico de vendas da empresa (o vendedor só vê as suas). */
  listar(params: FiltrosVendas): Promise<PaginaVendas> {
    return chamar(() => api.get<PaginaVendas>("/vendas", params));
  },

  /** Documentos fiscais da empresa. */
  facturas(params: FiltrosFacturas): Promise<PaginaFacturas> {
    return chamar(() => api.get<PaginaFacturas>("/facturas", params));
  },

  documento(id: string): Promise<FacturaDto> {
    return chamar(() => api.get<{ data: FacturaDto }>(`/facturas/${id}`)).then((r) => r.data);
  },

  /** Envia à AGT os documentos pendentes da empresa e consulta os enviados (só o fornecedor). */
  sincronizarFacturas(): Promise<SincronizacaoAgtDto> {
    return chamar(() => api.post<{ data: SincronizacaoAgtDto }>("/facturas/sincronizar", {})).then((r) => r.data);
  },

  /** Sincroniza um documento da empresa com a AGT e devolve-o actualizado. */
  sincronizarFactura(id: string): Promise<FacturaDto> {
    return chamar(() => api.post<{ data: FacturaDto }>(`/facturas/${id}/sincronizar`, {})).then((r) => r.data);
  },

  /** Nota de crédito total de uma FT/FR: repõe o stock e devolve o pago ao saldo (só o fornecedor). */
  emitirNotaCredito(id: string, motivo: string): Promise<FacturaDto> {
    return chamar(() => api.post<{ data: FacturaDto }>(`/facturas/${id}/nota-credito`, { motivo })).then((r) => r.data);
  },

  /** Fecha a venda em dívida sem cancelar: emite a FT e o recibo do que foi pago, para o produtor levar. */
  continuarDepois(vendaId: string): Promise<{ venda: VendaDto; recibo: FacturaDto | null }> {
    return chamar(() =>
      api.post<{ venda: VendaDto; recibo: FacturaDto | null }>(`/vendas/${vendaId}/continuar-depois`, {}),
    );
  },

  /** Documento fiscal da venda: a FR/FT, ou um documento concreto (ex.: um recibo). */
  factura(vendaId: string, documentoId?: string): Promise<FacturaDto> {
    return chamar(() =>
      api.get<{ data: FacturaDto }>(`/vendas/${vendaId}/factura`, documentoId ? { documento: documentoId } : undefined),
    ).then((r) => r.data);
  },
};

/** Série de faturação registada por um fornecedor. */
export interface SerieDto {
  id: number;
  supplier_id: string;
  supplier: { id: string; name: string; nif: string | null } | null;
  document_type: TipoDocumento;
  series: string;
  establishment: string;
  fiscal_year: number;
  counter: number;
  first_number: number | null;
  last_number: number | null;
  authorized_quantity: number | null;
  status: "ativa" | "fechada" | string;
  created_at: string | null;
}

export type FiltrosVendas = { page: number; per_page?: number; search?: string; estado?: string; de?: string; ate?: string; supplier_id?: string };
export type FiltrosFacturas = {
  page: number;
  per_page?: number;
  search?: string;
  tipo?: string;
  estado?: string;
  ano?: number;
  trimestre?: number;
  supplier_id?: string;
};

/**
 * Backoffice (MOSAP3Pay): só consulta, de todas as empresas. Vender, emitir
 * e registar séries faz-se no portal do fornecedor.
 */
export const backofficeVendasApi = {
  /** Indicadores, evolução diária, top produtos e fornecedores (sem estado: pendentes, parciais e pagas). */
  painel(params: { de: string; ate: string; estado?: string; supplier_id?: string }): Promise<PainelVendasDto> {
    return chamar(() => api.get<{ data: PainelVendasDto }>("/sales/painel", params)).then((r) => r.data);
  },
  listar(params: FiltrosVendas): Promise<PaginaVendas> {
    return chamar(() => api.get<PaginaVendas>("/sales", params));
  },
  obter(id: string): Promise<VendaDto & { fornecedor: FornecedorRef; vendedor: string | null; pos: string | null }> {
    return chamar(() => api.get<{ data: VendaDto & { fornecedor: FornecedorRef; vendedor: string | null; pos: string | null } }>(`/sales/${id}`)).then(
      (r) => r.data,
    );
  },
  facturas(params: FiltrosFacturas): Promise<PaginaFacturas> {
    return chamar(() => api.get<PaginaFacturas>("/invoices", params));
  },
  documento(id: string): Promise<FacturaDto> {
    return chamar(() => api.get<{ data: FacturaDto }>(`/invoices/${id}`)).then((r) => r.data);
  },
  /** Envia os documentos pendentes à AGT e consulta o estado dos enviados. */
  sincronizarFacturas(supplierId?: string): Promise<SincronizacaoAgtDto> {
    return chamar(() =>
      api.post<{ data: SincronizacaoAgtDto }>("/invoices/sincronizar", supplierId ? { supplier_id: supplierId } : {}),
    ).then((r) => r.data);
  },
  /** Sincroniza um documento com a AGT e devolve-o actualizado. */
  sincronizarFactura(id: string): Promise<FacturaDto> {
    return chamar(() => api.post<{ data: FacturaDto }>(`/invoices/${id}/sincronizar`, {})).then((r) => r.data);
  },
  series(params: { supplier_id?: string; tipo?: string; ano?: number; estado?: string } = {}): Promise<SerieDto[]> {
    return chamar(() => api.get<{ data: SerieDto[] }>("/invoice-series", params)).then((r) => r.data);
  },
};

/** Chave de idempotência nova para cada tentativa de parcela. */
export function novaChaveParcela(vendaId: string, parcela: number): string {
  const aleatorio =
    (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `pos-${vendaId.slice(0, 8)}-${parcela}-${aleatorio}`.slice(0, 100);
}
