import { api } from "@/integrations/api/client";

export interface PosShiftSession {
  shift_id: string;
  seller_id: string;
  seller_name: string;
  username: string;
  pos_id: string | null;
  pos_code: string | null;
  pos_label: string | null;
  opened_at: string;
}

export interface SellerLoginInfo {
  id: string;
  full_name: string;
  username: string;
  store_id: string | null;
}

export interface AvailablePosTerminal {
  id: string;
  pos_code: string;
  label: string | null;
}

const STORAGE_KEY = "mosap3pay.pos_shift.v1";
const MAX_AGE_HOURS = 12;

export function readShiftSession(supplierId: string): PosShiftSession | null {
  try {
    const raw = sessionStorage.getItem(`${STORAGE_KEY}:${supplierId}`);
    if (!raw) return null;
    const s = JSON.parse(raw) as PosShiftSession;
    const ageH = (Date.now() - new Date(s.opened_at).getTime()) / 36e5;
    if (ageH > MAX_AGE_HOURS) {
      sessionStorage.removeItem(`${STORAGE_KEY}:${supplierId}`);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function saveShiftSession(
  supplierId: string,
  session: PosShiftSession | null,
): void {
  if (session)
    sessionStorage.setItem(
      `${STORAGE_KEY}:${supplierId}`,
      JSON.stringify(session),
    );
  else sessionStorage.removeItem(`${STORAGE_KEY}:${supplierId}`);
}

export async function fetchSellerLoginInfo(
  supplierId: string,
  userId: string,
): Promise<SellerLoginInfo> {
  const res = await api.get<{ data: SellerLoginInfo[] }>("/supplier-seller", {
    user_id: userId,
    supplier_id: supplierId,
    per_page: 1,
  });
  const seller = res.data?.[0];
  if (!seller) throw new Error("Conta de vendedor não encontrada");
  return seller;
}

/** Terminais Ativos da loja do vendedor — para o listar no ecrã de início de turno. */
export async function fetchAvailablePosTerminals(
  supplierId: string,
  storeId: string,
): Promise<AvailablePosTerminal[]> {
  const res = await api.get<{ data: AvailablePosTerminal[] }>("/supplier-po", {
    supplier_id: supplierId,
    store_id: storeId,
    status: "Ativo",
    per_page: 999,
    order_by: "pos_code",
  });
  return res.data || [];
}

/**
 * Vai directamente ao backend perguntar se este vendedor já tem um turno
 * aberto — não depende do sessionStorage local, por isso continua a
 * funcionar depois de fechar a aba/browser ou trocar de browser (o turno é
 * o ciclo de vida real da sessão, não algo preso a uma aba específica).
 */
export async function fetchOpenShiftForSeller(
  sellerId: string,
): Promise<PosShiftSession | null> {
  const res = await api.get<{ data: any[] }>("/supplier-pos-shift", {
    seller_id: sellerId,
    status: "aberto",
    per_page: 1,
  });
  const sh = res.data?.[0];
  if (!sh) return null;
  return {
    shift_id: sh.id,
    seller_id: sellerId,
    seller_name: sh.supplier_sellers?.full_name ?? "",
    username: sh.supplier_sellers?.username ?? "",
    pos_id: sh.pos_id ?? null,
    pos_code: sh.supplier_pos?.pos_code ?? null,
    pos_label: sh.supplier_pos?.label ?? null,
    opened_at: sh.opened_at,
  };
}

/**
 * Abre (ou recupera, se já houver um em aberto) o turno do vendedor no
 * terminal escolhido. O backend re-valida tudo (terminal pertence à loja do
 * vendedor, está Ativo e livre) — nunca confia cegamente no `posId` do
 * cliente (ver MysqlRpcService::openPosShift). O código/etiqueta do terminal
 * vêm do que já foi listado para o picker (ver ShiftGate.tsx) — servem só
 * para mostrar no cabeçalho do kiosk, não para nenhuma validação.
 */
export async function openShift(
  supplierId: string,
  seller: SellerLoginInfo,
  terminal?: AvailablePosTerminal,
): Promise<PosShiftSession> {
  const shiftResp = await api.post<{
    data: { id: string; opened_at: string; pos_id: string | null };
  }>("/rpc/invoke", {
    name: "open_pos_shift",
    params: {
      _seller_id: seller.id,
      _pos_id: terminal?.id ?? null,
      _opening_note: null,
    },
  });
  const shiftData = shiftResp.data;
  const sh = Array.isArray(shiftData) ? shiftData[0] : shiftData;

  const session: PosShiftSession = {
    shift_id: sh.id,
    seller_id: seller.id,
    seller_name: seller.full_name,
    username: seller.username,
    pos_id: sh.pos_id ?? terminal?.id ?? null,
    pos_code: terminal?.pos_code ?? null,
    pos_label: terminal?.label ?? null,
    opened_at: sh.opened_at,
  };
  saveShiftSession(supplierId, session);
  return session;
}
