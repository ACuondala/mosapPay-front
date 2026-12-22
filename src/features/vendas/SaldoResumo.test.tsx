import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SaldoResumo, valorPagavelHoje } from "./SaldoResumo";
import type { LimitesHoje } from "./api";

const limites: LimitesHoje = {
  max_por_transaccao: 50000, max_transaccoes_dia: 3, usadas_hoje: 0, restantes_hoje: 3,
  valor_maximo_dia: 150000, valor_usado_hoje: 0, valor_restante_hoje: 150000, dia: "2026-12-22",
};

describe("SaldoResumo", () => {
  it("o que se paga hoje é o menor entre o valor do dia e as transacções que restam", () => {
    expect(valorPagavelHoje(limites)).toBe(150000);
    expect(valorPagavelHoje({ ...limites, restantes_hoje: 1 })).toBe(50000);
    expect(valorPagavelHoje({ ...limites, valor_restante_hoje: 20000 })).toBe(20000);
    expect(valorPagavelHoje(null)).toBeNull();
  });

  it("acima do saldo avisa quanto retirar", () => {
    render(<SaldoResumo saldo={100000} limites={limites} total={120000} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Saldo insuficiente: retire 20[\s.]?000/);
  });

  it("dentro do saldo e acima do dia, diz o que fica para os próximos dias", () => {
    render(<SaldoResumo saldo={500000} limites={limites} total={171000} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/os restantes 21[\s.]?000,00 Kz ficam para os próximos dias/)).toBeInTheDocument();
  });
});
