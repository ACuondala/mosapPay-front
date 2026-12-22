import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CartQtyInput, parseCartQty } from "./CartQtyInput";

describe("parseCartQty", () => {
  it("aceita inteiros e decimais com vírgula ou ponto", () => {
    expect(parseCartQty("3")).toBe(3);
    expect(parseCartQty("2,5")).toBe(2.5);
    expect(parseCartQty(" 1.25 ")).toBe(1.25);
  });
  it("recusa vazio, zero, negativos, texto e mais de 2 casas", () => {
    for (const v of ["", "0", "-1", "abc", "1,234", "1e3"]) expect(parseCartQty(v)).toBeNull();
  });
});

describe("CartQtyInput", () => {
  it("aplica a quantidade escrita ao carregar Enter", () => {
    const onCommit = vi.fn();
    render(<CartQtyInput value={2} unit="kg" onCommit={onCommit} />);
    const input = screen.getByLabelText("Quantidade (kg)");
    fireEvent.change(input, { target: { value: "7,5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith(7.5);
  });

  it("valor inválido volta ao anterior sem alterar o carrinho", () => {
    const onCommit = vi.fn();
    render(<CartQtyInput value={2} onCommit={onCommit} />);
    const input = screen.getByLabelText("Quantidade") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe("2");
  });

  it("acompanha alterações feitas pelos botões − / +", () => {
    const { rerender } = render(<CartQtyInput value={2} onCommit={vi.fn()} />);
    rerender(<CartQtyInput value={3} onCommit={vi.fn()} />);
    expect((screen.getByLabelText("Quantidade") as HTMLInputElement).value).toBe("3");
  });
});
