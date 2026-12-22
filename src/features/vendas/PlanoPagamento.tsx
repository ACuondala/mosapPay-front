import { AlertTriangle, CalendarClock, CheckCircle2, FileText, Loader2, RefreshCw, Smartphone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatKz } from "@/lib/numberFormat";
import { cn } from "@/lib/utils";
import type { DocumentoVendaDto, EstadoPagamento, VendaDto } from "./api";
import { EstadoVendaBadge } from "./EstadoVendaBadge";

interface Props {
  venda: VendaDto;
  /** Pede o PIN da próxima parcela (valor sugerido pelo servidor). */
  onPagar: () => void;
  /** Cancela a venda em aberto (as parcelas pagas são estornadas). */
  onCancelar?: () => void;
  /** Consulta já o estado do pedido de PIN em curso (o servidor pergunta à Unitel). */
  onVerificar?: () => void;
  /** Abre um documento da venda (FT, RC, FR) para ver e imprimir. */
  onVerDocumento?: (doc: DocumentoVendaDto) => void;
  /** Fecha sem cancelar: emite a FT e o recibo do que foi pago; a venda continua noutro dia. */
  onContinuarDepois?: () => void;
  aVerificar?: boolean;
  aProcessar?: boolean;
  className?: string;
}

const TITULO_DOCUMENTO: Record<string, string> = {
  FT: "Factura",
  FR: "Factura/Recibo",
  RC: "Recibo",
  NC: "Nota de Crédito",
  RG: "Recibo",
};

const ROTULO_PAGAMENTO: Record<EstadoPagamento, string> = {
  pendente: "A enviar",
  em_curso: "A aguardar PIN",
  pago: "Pago",
  falhado: "Não pago",
  expirado: "Sem resposta",
};

function diasAte(iso: string | null): number | null {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

/**
 * Plano de pagamento parcelar: progresso, próxima parcela, transacções que
 * restam hoje e histórico. As regras (valor por transacção, transacções e
 * valor por dia, prazo) vêm do servidor; aqui só se mostram.
 */
export function PlanoPagamento({ venda, onPagar, onCancelar, onVerificar, onVerDocumento, onContinuarDepois, aVerificar, aProcessar, className }: Props) {
  const { plano } = venda;
  const limites = plano.limites_hoje;
  const percentagem = venda.total > 0 ? Math.round((venda.pago / venda.total) * 100) : 0;
  const dias = diasAte(venda.prazo);
  const pagamentos = [...venda.pagamentos].reverse();
  const aberta = venda.estado === "pendente" || venda.estado === "parcial";
  const valorRestanteHoje = limites.valor_restante_hoje;
  const podePagarHoje = plano.aceita_pagamentos && !plano.pedido_em_curso;
  const pedido = plano.pedido_em_curso;
  const documentos = venda.documentos ?? [];
  const temFt = documentos.some((d) => d.tipo === "FT");
  // Com parcelas pagas e sem pedido em curso, pode fechar e continuar noutro dia.
  const continuaNoutroDia = aberta && !pedido && venda.pago > 0;
  const pedidoSemResposta = !!pedido?.expira_em && new Date(pedido.expira_em).getTime() <= Date.now();
  const horaLimite = pedido?.expira_em
    ? new Date(pedido.expira_em).toLocaleTimeString("pt-AO", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <section className={cn("space-y-4", className)} aria-label="Plano de pagamento">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Venda {venda.codigo}</p>
          <h3 className="text-base font-semibold">{venda.produtor.nome}</h3>
          <p className="text-xs text-muted-foreground">{venda.produtor.codigo}</p>
        </div>
        <EstadoVendaBadge estado={venda.estado} />
      </div>

      {venda.estado === "expirada" && (
        <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
          <p>
            Venda expirada sem pagamento completo. Os produtos voltaram ao stock e as parcelas pagas são devolvidas ao
            saldo do produtor.
          </p>
        </div>
      )}

      {venda.estado === "cancelada" && (
        <p className="rounded-md border bg-muted p-3 text-sm text-muted-foreground">
          Venda cancelada{venda.motivo_cancelamento ? `: ${venda.motivo_cancelamento}` : ""}.
        </p>
      )}

      <div className="space-y-2">
        <Progress value={percentagem} aria-label={`${percentagem}% pago`} />
        <dl className="grid grid-cols-3 gap-2 text-sm tabular-nums">
          <div>
            <dt className="text-xs text-muted-foreground">Pago</dt>
            <dd className="font-semibold">{formatKz(venda.pago)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Em dívida</dt>
            <dd className="font-semibold">{formatKz(venda.em_divida)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Total</dt>
            <dd className="font-semibold">{formatKz(venda.total)}</dd>
          </div>
        </dl>
      </div>

      {aberta && (
        <div className="space-y-3 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              Parcelas pagas hoje:{" "}
              <strong className="tabular-nums">
                {limites.usadas_hoje} de {limites.max_transaccoes_dia}
              </strong>
            </span>
            {dias !== null && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" />
                {dias > 0 ? `Prazo: ${dias} dia${dias === 1 ? "" : "s"}` : "Prazo terminado"}
              </span>
            )}
          </div>

          {pedido ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                {pedido.estado === "pendente"
                  ? `Pedido de PIN de ${formatKz(pedido.valor)} enviado à Unitel Money. A aguardar confirmação…`
                  : `PIN de ${formatKz(pedido.valor)} pedido ao produtor. A aguardar resposta…`}
              </p>
              <p className="text-xs text-muted-foreground">
                {pedidoSemResposta
                  ? "A Unitel ainda não respondeu. A confirmar o estado do pedido…"
                  : horaLimite
                    ? `Se não houver resposta até às ${horaLimite}, o pedido é anulado e pode pedir o PIN de novo ou cancelar a venda.`
                    : "O estado é verificado automaticamente."}
              </p>
              {onVerificar && (
                <Button variant="outline" size="sm" className="w-full" onClick={onVerificar} disabled={aVerificar}>
                  {aVerificar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Verificar agora
                </Button>
              )}
            </div>
          ) : podePagarHoje ? (
            <Button className="w-full" onClick={onPagar} disabled={aProcessar}>
              {aProcessar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
              Pedir PIN da parcela {venda.parcelas_pagas + 1}: {formatKz(plano.proxima_parcela)}
            </Button>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {limites.restantes_hoje <= 0
                  ? `O produtor já pagou ${limites.max_transaccoes_dia} parcelas hoje. Pode continuar a pagar amanhã.`
                  : valorRestanteHoje !== undefined && valorRestanteHoje <= 0
                    ? "O produtor atingiu o valor máximo de pagamentos de hoje. Pode continuar a pagar amanhã."
                    : "Não é possível pedir uma parcela agora."}
              </p>
            </div>
          )}

          {continuaNoutroDia && onContinuarDepois && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs text-muted-foreground">
                A venda não é cancelada: emite-se a factura (FT){temFt ? "" : " e"} o recibo do que foi pago, e o produtor leva o
                recibo. Continua a pagar noutro dia.
              </p>
              <Button
                className="w-full"
                variant={podePagarHoje ? "outline" : "default"}
                onClick={onContinuarDepois}
                disabled={aProcessar}
              >
                {aProcessar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                Fechar e continuar noutro dia
              </Button>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Cada transacção vai até {formatKz(limites.max_por_transaccao)}
            {limites.valor_maximo_dia ? `; até ${formatKz(limites.valor_maximo_dia)} por dia` : ""}.
            {!venda.produtos_entregues && " Os produtos são entregues quando a venda estiver totalmente paga."}
          </p>
        </div>
      )}

      {venda.estado === "pago" && (
        <p className="flex items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4" />
          Pagamento concluído. Produtos entregues. Factura {venda.factura.numero ?? "(a emitir)"}.
        </p>
      )}

      {pagamentos.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Parcelas</h4>
          <ul className="divide-y rounded-md border text-sm">
            {pagamentos.map((p) => (
              <li key={p.referencia} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="tabular-nums">
                  {p.numero_parcela}.ª · {formatKz(p.valor)}
                </span>
                <span className="flex items-center gap-1 text-xs">
                  {p.estado === "pago" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : p.estado === "falhado" || p.estado === "expirado" ? (
                    <XCircle className="h-3.5 w-3.5 text-destructive" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {ROTULO_PAGAMENTO[p.estado]}
                  {p.estado === "falhado" && p.mensagem ? ` — ${p.mensagem}` : ""}
                  {p.estorno ? ` · estorno ${p.estorno}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {documentos.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Documentos</h4>
          <ul className="divide-y rounded-md border text-sm">
            {documentos.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {TITULO_DOCUMENTO[d.tipo] ?? d.tipo} {d.numero}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {new Date(d.data).toLocaleDateString("pt-AO")} · {formatKz(d.valor)}
                  </span>
                </span>
                {onVerDocumento && (
                  <Button variant="outline" size="sm" onClick={() => onVerDocumento(d)}>
                    <FileText className="mr-1 h-3.5 w-3.5" /> Ver / imprimir
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {venda.factura.erro && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Documento fiscal pendente: {venda.factura.erro}. Será reenviado automaticamente.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Factura: {venda.factura.numero ?? "a emitir"}
          {venda.produtos_entregues && " · Produtos entregues"}
        </span>
        {onCancelar && aberta && !plano.pedido_em_curso && !temFt && (
          <Button variant="ghost" size="sm" onClick={onCancelar} disabled={aProcessar}>
            Cancelar venda
          </Button>
        )}
      </div>
    </section>
  );
}

