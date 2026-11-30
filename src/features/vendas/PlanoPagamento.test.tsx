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
    factura: { id: "ft1", numero: "FT LOJA-A26/12", erro: null },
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
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Pode continuar a pagar amanhã/)).toBeInTheDocument();
  });

  it("venda em atraso avisa que o produtor não pode comprar mais", () => {
    render(<PlanoPagamento venda={venda({ estado: "em_atraso", estado_rotulo: "Em atraso" })} onPagar={vi.fn()} />);

    expect(screen.getByText(/não pode fazer novas compras/)).toBeInTheDocument();
  });

  it("venda concluída mostra a factura concluída e não pede mais pagamentos", () => {
    const v = venda({ estado: "pago", estado_rotulo: "Concluída", pago: 180000, em_divida: 0 });
    v.plano.aceita_pagamentos = false;
    render(<PlanoPagamento venda={v} onPagar={vi.fn()} />);

    expect(screen.getByText(/Factura FT LOJA-A26\/12 concluída/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir PIN/ })).not.toBeInTheDocument();
  });

  it("só oferece cancelar antes do primeiro pagamento", () => {
    const onCancelar = vi.fn();
    const { rerender } = render(<PlanoPagamento venda={venda()} onPagar={vi.fn()} onCancelar={onCancelar} />);
    expect(screen.queryByRole("button", { name: "Cancelar venda" })).not.toBeInTheDocument();

    rerender(
      <PlanoPagamento
        venda={venda({ estado: "pendente", pago: 0, em_divida: 180000, parcelas_pagas: 0, produtos_entregues: false })}
        onPagar={vi.fn()}
        onCancelar={onCancelar}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar venda" }));
    expect(onCancelar).toHaveBeenCalledOnce();
  });
});
