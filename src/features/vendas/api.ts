/**
 * Venda com pagamento parcelar (backend: módulo Vendas).
 *
 * O browser só envia produto e quantidade. Preços, totais, saldo, limites
 * (50.000 Kz por transacção, 3 por dia) e estados são sempre do servidor.
 */
import { ApiError, apiFetch, api } from "@/integrations/api/client";

export type EstadoVenda = "pendente" | "parcial" | "pago" | "em_atraso" | "cancelada";
export type EstadoPagamento = "pendente" | "em_curso" | "pago" | "falhado";

export interface PagamentoDto {
  referencia: string;
  venda_id: string;
  estado: EstadoPagamento;
  valor: number;
  numero_parcela: number;
  mensagem: string | null;
  transaccao_unitel: string | null;
  criado_em: string | null;
  concluido_em: string | null;
}

export interface LimitesHoje {
  max_por_transaccao: number;
  max_transaccoes_dia: number;
  usadas_hoje: number;
  restantes_hoje: number;
  dia: string;
}

export interface VendaItemDto {
  produto_id: string;
  nome: string;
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
  produtor: { codigo: string; nome: string };
  subtotal: number;
  iva: number;
  total: number;
  pago: number;
  em_divida: number;
  parcelas_pagas: number;
  prazo: string | null;
  produtos_entregues: boolean;
  concluida_em: string | null;
  factura: { id: string | null; numero: string | null; erro: string | null };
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

export const vendasApi = {
  criar(input: {
    supplier_id: string;
    farmer_code: string;
    items: { product_id: string; quantity: number }[];
    shift_id?: string | null;
    seller_name?: string | null;
  }): Promise<VendaDto> {
    return chamar(() => api.post<{ data: VendaDto }>("/vendas", input)).then((r) => r.data);
  },

  obter(id: string): Promise<VendaDto> {
    return chamar(() => api.get<{ data: VendaDto }>(`/vendas/${id}`)).then((r) => r.data);
  },

  /** Venda em aberto do produtor (para continuar a pagar). */
  emAberto(farmerCode: string): Promise<{
    data: VendaDto | null;
    existe_noutro_fornecedor?: boolean;
    limites_hoje?: LimitesHoje;
  }> {
    return chamar(() => api.get(`/vendas/em-aberto/${encodeURIComponent(farmerCode)}`));
  },

  /**
   * Pede o PIN da próxima parcela. Sem valor, o servidor usa o máximo
   * permitido (50.000 Kz ou o que falta). A chave de idempotência evita um
   * segundo PIN se o pedido for repetido (duplo clique, rede instável).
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

  /** Só possível sem nenhuma parcela paga (nada foi entregue). */
  cancelar(vendaId: string, motivo: string): Promise<VendaDto> {
    return chamar(() => api.post<{ data: VendaDto }>(`/vendas/${vendaId}/cancelar`, { motivo })).then((r) => r.data);
  },
};

/** Chave de idempotência nova para cada tentativa de parcela. */
export function novaChaveParcela(vendaId: string, parcela: number): string {
  const aleatorio =
    (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `pos-${vendaId.slice(0, 8)}-${parcela}-${aleatorio}`.slice(0, 100);
}
