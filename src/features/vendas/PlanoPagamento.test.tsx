import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PlanoPagamento } from "./PlanoPagamento";
import type { VendaDto } from "./api";

function venda(parcial: Partial<VendaDto> = {}): VendaDto {
  return {
    id: "v1",
    codigo: "VND-20261012-000123",
    estado: "parcial",
    estado_rotulo: "Parcial",
    fornecedor_id: "f1",
    produtor: { codigo: "AGR-923000001", nome: "Maria Domingos" },
    subtotal: 157894.74,
    iva: 22105.26,
    total: 180000,
    pago: 100000,
    em_divida: 80000,
    parcelas_pagas: 2,
    prazo: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    produtos_entregues: true,
    concluida_em: null,
    factura: { id: "fr1", numero: "FR FR6126S1N/12", erro: null },
    plano: {
      aceita_pagamentos: true,
      proxima_parcela: 50000,
      limites_hoje: { max_por_transaccao: 50000, max_transaccoes_dia: 3, usadas_hoje: 2, restantes_hoje: 1, dia: "2026-10-12" },
      pedido_em_curso: null,
    },
    pagamentos: [],
    itens: [],
    criada_em: "2026-10-12T09:00:00Z",
    ...parcial,
  };
}

describe("PlanoPagamento", () => {
  it("mostra transacções usadas hoje e pede a próxima parcela", () => {
    const onPagar = vi.fn();
    render(<PlanoPagamento venda={venda()} onPagar={onPagar} />);

    expect(screen.getByText("2 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pedir PIN da parcela 3/ }));
    expect(onPagar).toHaveBeenCalledOnce();
  });

  it("sem transacções restantes hoje, não deixa pedir PIN e diz quando continuar", () => {
    const v = venda();
    v.plano.limites_hoje = { ...v.plano.limites_hoje, usadas_hoje: 3, restantes_hoje: 0 };
    v.plano.aceita_pagamentos = false;
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Pode continuar a pagar amanhã/)).toBeInTheDocument();
  });

  it("com o valor diário esgotado, explica que continua amanhã", () => {
    const v = venda();
    v.plano.limites_hoje = { ...v.plano.limites_hoje, valor_maximo_dia: 150000, valor_usado_hoje: 150000, valor_restante_hoje: 0 };
    v.plano.aceita_pagamentos = false;
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
    expect(screen.getByText(/valor máximo de pagamentos de hoje/)).toBeInTheDocument();
  });

  it("venda expirada avisa que o stock voltou e as parcelas são devolvidas", () => {
    const v = venda({ estado: "expirada", estado_rotulo: "Expirada" });
    v.plano.aceita_pagamentos = false;
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.getByText(/Venda expirada/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
  });

  it("venda concluída mostra a factura concluída e não pede mais pagamentos", () => {
    const v = venda({ estado: "pago", estado_rotulo: "Concluída", pago: 180000, em_divida: 0 });
    v.plano.aceita_pagamentos = false;
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.getByText(/Produtos entregues\. Factura FR FR6126S1N\/12/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
  });

  it("oferece cancelar enquanto a venda está em aberto e sem PIN em curso", () => {
    const onCancelar = vi.fn();
    const v = venda();
    const { rerender } = render(<PlanoPagamento venda={v} onPagar={vi.fn()} onCancelar={onCancelar} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar venda" }));
    expect(onCancelar).toHaveBeenCalledOnce();

    const emCurso = venda();
    emCurso.plano.pedido_em_curso = {
      referencia: "MOSAP3X", venda_id: "v1", estado: "em_curso", valor: 50000, numero_parcela: 3,
      mensagem: null, transaccao_unitel: null, criado_em: null, concluido_em: null,
    };
    rerender(<PlanoPagamento venda={emCurso} onPagar={vi.fn()} onCancelar={onCancelar} />);
    expect(screen.queryByRole("button", { name: "Cancelar venda" })).not.toBeInTheDocument();

    rerender(<PlanoPagamento venda={venda({ estado: "pago", pago: 180000, em_divida: 0 })} onPagar={vi.fn()} onCancelar={onCancelar} />);
    expect(screen.queryByRole("button", { name: "Cancelar venda" })).not.toBeInTheDocument();
  });

  it("ainda pode pagar hoje: também deixa fechar e continuar noutro dia (com parcelas pagas)", () => {
    const onContinuarDepois = vi.fn();
    render(<PlanoPagamento venda={venda()} onPagar={vi.fn()} onContinuarDepois={onContinuarDepois} />);
    expect(screen.getByRole("button", { name: /Pedir PIN da parcela 3/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fechar e continuar noutro dia" }));
    expect(onContinuarDepois).toHaveBeenCalledOnce();
  });

  it("sem parcelas pagas não há fechar para outro dia", () => {
    render(<PlanoPagamento venda={venda({ pago: 0, estado: "pendente", parcelas_pagas: 0 })} onPagar={vi.fn()} onContinuarDepois={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Fechar e continuar noutro dia" })).not.toBeInTheDocument();
  });

  it("limite de hoje atingido: mostra FT e recibo, fecha sem cancelar e não deixa cancelar", () => {
    const v = venda({
      factura: { id: "ft1", numero: "FT FT6126S1N/3", erro: null },
      documentos: [
        { id: "ft1", tipo: "FT", numero: "FT FT6126S1N/3", data: "2026-10-12", valor: 180000, estado_agt: "enviado" },
        { id: "rc1", tipo: "RC", numero: "RC RC6126S1N/7", data: "2026-10-12", valor: 150000, estado_agt: "enviado" },
      ],
    });
    v.plano.limites_hoje = { ...v.plano.limites_hoje, valor_maximo_dia: 150000, valor_usado_hoje: 150000, valor_restante_hoje: 0 };
    v.plano.aceita_pagamentos = false;
    const onVerDocumento = vi.fn();
    const onContinuarDepois = vi.fn();
    const onCancelar = vi.fn();
    render(
      <PlanoPagamento
        venda={v}
        onPagar={vi.fn()}
        onCancelar={onCancelar}
        onVerDocumento={onVerDocumento}
        onContinuarDepois={onContinuarDepois}
      />,
    );

    expect(screen.getByText(/o produtor leva o\s+recibo/)).toBeInTheDocument();
    expect(screen.getByText("Recibo RC RC6126S1N/7")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Ver \/ imprimir/ })[1]);
    expect(onVerDocumento).toHaveBeenCalledWith(expect.objectContaining({ id: "rc1" }));

    fireEvent.click(screen.getByRole("button", { name: "Fechar e continuar noutro dia" }));
    expect(onContinuarDepois).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Cancelar venda" })).not.toBeInTheDocument();
  });
});
