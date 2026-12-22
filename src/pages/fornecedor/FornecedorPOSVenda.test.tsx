import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import FornecedorPOSVenda from "./FornecedorPOSVenda";

vi.mock("@/pages/Mosap3PayPOS", () => ({ default: () => <div>kiosk</div> }));
vi.mock("@/components/fornecedor/ShiftGate", () => ({ default: () => <div>turno do vendedor</div> }));
vi.mock("sonner", () => ({ toast: { info: vi.fn() } }));

function renderComo(isSeller: boolean) {
  return render(
    <MemoryRouter initialEntries={["/fornecedor/pos/venda"]}>
      <Routes>
        <Route path="/fornecedor" element={<Outlet context={{ supplier: { id: "s1" }, isSeller }} />}>
          <Route path="pos" element={<div>Terminais POS</div>} />
          <Route path="pos/venda" element={<FornecedorPOSVenda />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("Ecrã de venda do POS", () => {
  it("a conta do fornecedor não entra: vai para os terminais POS", () => {
    renderComo(false);
    expect(screen.getByText("Terminais POS")).toBeInTheDocument();
    expect(screen.queryByText("kiosk")).not.toBeInTheDocument();
  });

  it("o vendedor entra pelo turno (kiosk)", () => {
    renderComo(true);
    expect(screen.getByText("turno do vendedor")).toBeInTheDocument();
  });
});
