import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import ShiftGate from "./ShiftGate";
import type { PortalPosSession } from "@/integrations/api/supplierPortal";

const user = { id: "u1" };
const clearSession = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user, clearSession }) }));

const portal = vi.hoisted(() => ({
  posSession: vi.fn(),
  openShift: vi.fn(),
  closeShift: vi.fn(),
}));
vi.mock("@/integrations/api/supplierPortal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/integrations/api/supplierPortal")>()),
  supplierPortalApi: portal,
}));

const seller = { id: "s1", name: "Ana Vendedora", store: { id: "st1", name: "Loja Centro" } };

function renderGate(onShiftReady = vi.fn()) {
  render(
    <ShiftGate onShiftReady={onShiftReady}>
      {() => <div>ecrã de venda</div>}
    </ShiftGate>,
  );
  return onShiftReady;
}

describe("ShiftGate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retoma o turno aberto devolvido pela API e mostra o POS", async () => {
    portal.posSession.mockResolvedValue({
      seller,
      shift: {
        id: "sh1", status: "aberto", pos_id: "p1", pos_code: "POS-01", pos_label: null,
        opening_amount: 0, opened_at: new Date().toISOString(), closed_at: null,
      },
      terminals: [],
    } satisfies PortalPosSession);

    const onReady = renderGate();
    expect(await screen.findByText("ecrã de venda")).toBeInTheDocument();
    expect(onReady).toHaveBeenCalledWith(
      expect.objectContaining({ shift_id: "sh1", seller_id: "s1", seller_name: "Ana Vendedora", pos_code: "POS-01" }),
    );
  });

  it("sem turno, pede para escolher o terminal da loja", async () => {
    portal.posSession.mockResolvedValue({
      seller,
      shift: null,
      terminals: [
        { id: "p1", pos_code: "POS-01", label: null, busy_by: null },
        { id: "p2", pos_code: "POS-02", label: null, busy_by: "Rui" },
      ],
    } satisfies PortalPosSession);

    renderGate();
    expect(await screen.findByText("Escolha o seu terminal")).toBeInTheDocument();
    expect(screen.getByText(/da loja Loja Centro/)).toBeInTheDocument();
    expect(screen.queryByText("ecrã de venda")).not.toBeInTheDocument();
  });

  it("mostra o erro da API quando não consegue carregar a sessão", async () => {
    portal.posSession.mockRejectedValue(new Error("Um vendedor só usa o terminal POS."));
    renderGate();
    await waitFor(() =>
      expect(screen.getByText("Não foi possível abrir o terminal")).toBeInTheDocument(),
    );
  });
});
