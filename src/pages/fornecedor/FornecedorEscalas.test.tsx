import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FornecedorEscalas from "./FornecedorEscalas";
import type { PortalScheduleCalendar } from "@/integrations/api/supplierPortal";
import { ApiError } from "@/integrations/api/client";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const portal = vi.hoisted(() => ({ schedules: vi.fn(), saveSchedule: vi.fn(), removeSchedule: vi.fn() }));
vi.mock("@/integrations/api/supplierPortal", () => ({ supplierPortalApi: portal }));

const calendar: PortalScheduleCalendar = {
  data: [{
    id: "e1", seller_id: "s1", seller_name: "Maria", store_id: "l1", work_date: "2026-12-18",
    start_time: "08:00", end_time: "17:00", note: null, color: "#10B981", editable: true,
  }],
  sellers: [{ id: "s1", name: "Maria", store_id: "l1", color: "#10B981" }],
  stores: [{ id: "l1", name: "Loja Centro" }],
  meta: { from: "2026-11-30", to: "2027-01-03", today: "2026-12-15", can_manage: true },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><FornecedorEscalas /></QueryClientProvider>);
}

describe("FornecedorEscalas", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00"));
    portal.schedules.mockResolvedValue(calendar);
    portal.saveSchedule.mockResolvedValue(calendar.data[0]);
  });
  afterEach(() => vi.useRealTimers());

  it("clicar num dia de hoje em diante abre a nova escala desse dia; dias passados não", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("08:00 Maria")).toBeTruthy();
    expect(portal.schedules).toHaveBeenCalledWith({ from: "2026-11-30", to: "2027-01-03", store_id: undefined });

    // Dia passado: não é um botão.
    expect(screen.queryByRole("button", { name: /Criar escala em 14 de dezembro/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Criar escala em 20 de dezembro/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Nova escala")).toBeTruthy();
    expect(within(dialog).getByText(/20 de dezembro de 2026/)).toBeTruthy();
    // Sem vendedor não grava.
    expect((within(dialog).getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("abrir uma escala e alterar a hora envia à API, que valida", async () => {
    const user = userEvent.setup();
    portal.saveSchedule.mockRejectedValueOnce(new ApiError("Dados inválidos", 422, {
      errors: { end_time: ["A hora de saída tem de ser depois da hora de entrada."] },
    }));
    renderPage();

    await user.click(await screen.findByText("08:00 Maria"));
    const dialog = await screen.findByRole("dialog");
    const end = within(dialog).getByLabelText(/^Hora de saída/);
    await user.clear(end);
    await user.type(end, "18:30");
    await user.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(portal.saveSchedule).toHaveBeenCalledWith(
      { seller_id: "s1", work_date: "2026-12-18", start_time: "08:00", end_time: "18:30", note: null, color: "#10B981" }, "e1",
    ));
    expect(await within(dialog).findByText("A hora de saída tem de ser depois da hora de entrada.")).toBeTruthy();
  });
});
