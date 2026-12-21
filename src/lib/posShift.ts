import {
  supplierPortalApi,
  type PortalPosSession,
  type PortalPosShift,
  type PortalPosTerminal,
} from "@/integrations/api/supplierPortal";

/**
 * Turno do vendedor no terminal POS. Toda a validação (terminal da loja do
 * vendedor, ativo e livre; um turno aberto por vendedor) é feita pela API em
 * /supplier-portal/pos-session — o front só mostra o estado que ela devolve.
 */
export interface PosShiftSession {
  shift_id: string;
  seller_id: string;
  seller_name: string;
  pos_id: string | null;
  pos_code: string | null;
  pos_label: string | null;
  opened_at: string;
  schedule_end: string | null;
  auto_close_at: string | null;
}

export interface SellerLoginInfo {
  id: string;
  full_name: string;
  store_id: string | null;
  store_name: string | null;
}

export type AvailablePosTerminal = PortalPosTerminal;

export interface PosSessionState {
  seller: SellerLoginInfo;
  shift: PosShiftSession | null;
  terminals: AvailablePosTerminal[];
}

function toSession(
  seller: SellerLoginInfo,
  shift: PortalPosShift,
): PosShiftSession {
  return {
    shift_id: shift.id,
    seller_id: seller.id,
    seller_name: seller.full_name,
    pos_id: shift.pos_id,
    pos_code: shift.pos_code,
    pos_label: shift.pos_label,
    opened_at: shift.opened_at,
    schedule_end: shift.schedule_end ?? null,
    auto_close_at: shift.auto_close_at ?? null,
  };
}

function toSeller(s: PortalPosSession["seller"]): SellerLoginInfo {
  return {
    id: s.id,
    full_name: s.name ?? "",
    store_id: s.store?.id ?? null,
    store_name: s.store?.name ?? null,
  };
}

/** Estado actual: o turno aberto (se houver) ou os terminais da loja. */
export async function fetchPosSession(): Promise<PosSessionState> {
  const res = await supplierPortalApi.posSession();
  const seller = toSeller(res.seller);
  return {
    seller,
    shift: res.shift ? toSession(seller, res.shift) : null,
    terminals: res.terminals,
  };
}

/** Abre (ou recupera, se já houver um aberto) o turno no terminal escolhido. */
export async function openShift(
  seller: SellerLoginInfo,
  posId: string,
): Promise<PosShiftSession> {
  return toSession(seller, await supplierPortalApi.openShift({ pos_id: posId }));
}

export async function closeShift(note?: string): Promise<void> {
  await supplierPortalApi.closeShift({ note: note ?? null });
}
