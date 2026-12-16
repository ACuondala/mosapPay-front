import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import EcaCombobox from "./EcaCombobox";

// O popover e o cmdk usam APIs que o jsdom não tem.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function () {};

const options = [
  { id: "1", name: "São José", hint: "Chibia" },
  { id: "2", name: "Elavoko", hint: "Bocoio" },
  { id: "3", name: "1 De Maio", hint: "Balombo" },
];

describe("EcaCombobox", () => {
  it("pesquisa sem acentos e escolhe a escola", () => {
    const onChange = vi.fn();
    render(<EcaCombobox value="" onChange={onChange} options={options} />);

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByPlaceholderText("Pesquisar escola de campo…"), { target: { value: "sao jo" } });

    expect(screen.getByText("São José")).toBeTruthy();
    expect(screen.queryByText("Elavoko")).toBeNull();

    fireEvent.click(screen.getByText("São José"));
    expect(onChange).toHaveBeenCalledWith("1");
  });

  it("procura também pelo município", () => {
    render(<EcaCombobox value="" onChange={() => {}} options={options} />);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByPlaceholderText("Pesquisar escola de campo…"), { target: { value: "bocoio" } });

    expect(screen.getByText("Elavoko")).toBeTruthy();
    expect(screen.queryByText("1 De Maio")).toBeNull();
  });

  it("mostra a escola escolhida e o aviso quando está desativado", () => {
    const { rerender } = render(<EcaCombobox value="2" onChange={() => {}} options={options} />);
    expect(screen.getByRole("combobox").textContent).toContain("Elavoko");

    rerender(<EcaCombobox value="" onChange={() => {}} options={[]} disabled disabledPlaceholder="Selecione a província primeiro" />);
    expect(screen.getByRole("combobox").textContent).toContain("Selecione a província primeiro");
  });
});
