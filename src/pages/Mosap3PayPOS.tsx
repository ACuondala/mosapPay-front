import { useSetting } from "@/hooks/useSettings";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Monitor,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  User,
  Package,
  AlertTriangle,
  Check,
  Printer,
  Maximize,
  Minimize,
  Keyboard,
  Smartphone,
  Settings2,
  Users,
  Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Ban, ShieldAlert, Send, LogOut } from "lucide-react";
import { getErrorMessage, getStoredUser } from "@/integrations/api/client";
import { supplierPortalApi } from "@/integrations/api/supplierPortal";
import { toast } from "sonner";
import { InvoicePDF, type InvoiceData } from "@/components/InvoicePDF";
import { invoiceDataFromFactura } from "@/features/vendas/facturaModelo";
import { classifyError, withRetry } from "@/lib/errorHandling";
import { FARMER_PAGE_SIZE, shouldSearch } from "@/lib/farmerSearch";
import {
  vendasApi,
  novaChaveParcela,
  VendaError,
  type DocumentoVendaDto,
  type LimitesHoje,
  type ProdutorPos,
  type VendaDto,
} from "@/features/vendas/api";
import { PlanoPagamento } from "@/features/vendas/PlanoPagamento";
import { CartQtyInput } from "@/features/vendas/CartQtyInput";
import { SaldoResumo } from "@/features/vendas/SaldoResumo";
import { usePatecLabel } from "@/hooks/usePatecLabel";

interface Farmer {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
  patec: number | null;
  patec_code: string | null;
  photo_frontal_url: string | null;
  saldo_final: string | null;
  valor_recebido: string | null;
  total_gasto: string | null;
  sim_status: string | null;
  /** Motivo (da API) pelo qual não pode comprar; null = pode. */
  bloqueio: string | null;
  venda_em_aberto: ProdutorPos["venda_em_aberto"];
}

/** Produtor da API do POS no formato que o ecrã usa (telefone já mascarado). */
function produtorParaFarmer(p: ProdutorPos): Farmer {
  return {
    id: p.id,
    code: p.codigo,
    full_name: p.nome,
    phone: p.telefone,
    patec: p.patec?.numero ?? null,
    patec_code: p.patec?.codigo ?? null,
    photo_frontal_url: null,
    saldo_final: String(p.saldo_disponivel),
    valor_recebido: null,
    total_gasto: null,
    sim_status: p.estado_sim,
    bloqueio: p.bloqueio,
    venda_em_aberto: p.venda_em_aberto,
  };
}

export type PatecBlockReason =
  | "inactive_patec"
  | "no_seasons"
  | "no_active_seasons"
  | "season_future"
  | "season_closed"
  | "sem_patec"
  | "unknown_code";

export interface PatecBlockDetail {
  reason: PatecBlockReason;
  title: string;
  message: string;
  hint: string;
  patecName?: string;
  nextSeason?: { name: string; start_date: string };
  lastSeason?: { name: string; end_date: string };
}

export interface PatecValidity {
  code: string;
  patecName: string;
  seasonName: string;
  endDate: string;
}

export type PatecAvailability =
  | { ok: true; validity?: PatecValidity }
  | { ok: false; detail: PatecBlockDetail };

const fmtDate = (d: string) => {
  try {
    return new Date(d).toLocaleDateString("pt-AO");
  } catch {
    return d;
  }
};

interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  stock: number;
  min_stock: number;
  patec_number: number | null;
  max_per_farmer_per_season: number | null;
  iva_rate: number;
  supplier_id: string;
}

interface PatecItemFull {
  id: string;
  name: string;
  category: string;
  patec_number: number | null;
  base_quantity: number | null;
  unit: string | null;
  /** Produto desta empresa que corresponde ao item (ligado pela API). */
  product_id: string | null;
  /** Quantidade do PATEC (máximo por venda), calculada pela API. */
  recommended_qty: number;
}

interface CartItem {
  product: Product;
  quantity: number;
  recommendedQty: number; // quantidade obrigatória/máxima definida pelo PATEC
}

interface Supplier {
  id: string;
  name: string;
  nif?: string;
}

/** Shape devolvida por POST /pos-sale/{id}/create-invoice quando a factura AGT real já existe. */
interface RealInvoice {
  id: string;
  document_no: string;
  document_type: string;
  subtotal: number | string;
  vat_amount: number | string;
  total: number | string;
  lines?: Array<{
    description: string;
    quantity: number | string;
    unit_price_base: number | string;
    tax_percentage: number | string;
    tax_contribution: number | string;
    line_gross: number | string;
  }>;
}

interface ShiftContext {
  shift_id: string;
  seller_id: string;
  seller_name: string;
  pos_id: string | null;
  pos_code: string | null;
  pos_label: string | null;
}

interface Mosap3PayPOSProps {
  forcedSupplierId?: string;
  shiftContext?: ShiftContext;
  /** Fecha o turno e termina a sessão — só relevante numa sessão de vendedor (ver ShiftGate.tsx). */
  onExitShift?: () => void;
  /** Avisa o ShiftGate se há uma venda em curso (carrinho com itens, a processar,
   * ou a aguardar PIN/OTP) — usado para bloquear o fecho do turno a meio de
   * uma venda e para não fechar sozinho ao fechar a aba/browser. */
  onSaleActivityChange?: (active: boolean) => void;
}

const Mosap3PayPOS = ({
  forcedSupplierId,
  shiftContext,
  onExitShift,
  onSaleActivityChange,
}: Mosap3PayPOSProps = {}) => {
  const { labelByLegacy: patecLabel } = usePatecLabel({ activeOnly: true });
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    forcedSupplierId || "",
  );
  const [products, setProducts] = useState<Product[]>([]);
  // null = ainda a verificar. Cada fornecedor tem de ter a sua própria série
  // de facturação (ver InvoiceSeriesCounter::resolveEstablishment no backend,
  // que já bloqueia a factura); isto só avisa/impede a venda mais cedo, antes
  // de chegar ao pagamento, tanto no POS do admin como no kiosk do vendedor.
  const [supplierHasSeries, setSupplierHasSeries] = useState<boolean | null>(
    null,
  );
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const lastPrefilledFarmerRef = useRef<string | null>(null);
  const [patecBlock, setPatecBlock] = useState<PatecBlockDetail | null>(null);
  const [patecValidity, setPatecValidity] = useState<PatecValidity | null>(
    null,
  );
  const [farmerSearch, setFarmerSearch] = useState("");
  const [farmerSuggestions, setFarmerSuggestions] = useState<Farmer[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [farmerHasMore, setFarmerHasMore] = useState(false);
  const [farmerLoadingMore, setFarmerLoadingMore] = useState(false);
  const [farmerTotalCount, setFarmerTotalCount] = useState<number | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [processing, setProcessing] = useState(false);
  const [contactingManager, setContactingManager] = useState(false);
  const [contactConfirmOpen, setContactConfirmOpen] = useState(false);
  const [managers, setManagers] = useState<
    Array<{ user_id: string; full_name: string; role: string }>
  >([]);
  const [managersLoading, setManagersLoading] = useState(false);
  const [managerRoleFilter, setManagerRoleFilter] = useState<string>("__all__");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [lastSaleCode, setLastSaleCode] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<
    "idle" | "processing" | "polling" | "paid" | "failed"
  >("idle");
  const [lastSaleId, setLastSaleId] = useState("");
  const [invoiceData, setInvoiceData] = useState<InvoiceData | null>(null);
  const [invoiceQR, setInvoiceQR] = useState("");
  const [showInvoice, setShowInvoice] = useState(false);
  // Sessão de vendedor (shiftContext presente) abre sempre em kiosk — é o
  // único ecrã que vai ver, ver FornecedorLayout.tsx.
  const [kioskMode, setKioskMode] = useState(() => !!shiftContext);
  const [kioskCategory, setKioskCategory] = useState("Todos");
  const [kioskPayMethod, setKioskPayMethod] = useState("unitel_money");
  const [kioskDocType, setKioskDocType] = useState<"factura" | "frecibo">(
    "factura",
  );
  const farmerSearchRef = useRef<HTMLInputElement>(null);
  const productSearchRef = useRef<HTMLInputElement>(null);
  const posContainerRef = useRef<HTMLDivElement>(null);

  // Purchased quantities this season (per farmer)
  const [seasonPurchases, setSeasonPurchases] = useState<
    Record<string, number>
  >({});
  const [patecItems, setPatecItems] = useState<PatecItemFull[]>([]);
  const [farmerBalance, setFarmerBalance] = useState<number>(0);
  /** Limites de pagamento de hoje do produtor (do contexto da API). */
  const [limitesHoje, setLimitesHoje] = useState<LimitesHoje | null>(null);

  // Parcela selecionada (após escolher agricultor)

  // OTP do agricultor (verificação prévia ao pagamento Unitel Money)
  const [otpDialogOpen, setOtpDialogOpen] = useState(false);
  const [otpId, setOtpId] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<string | null>(null);
  const [otpMaskedPhone, setOtpMaskedPhone] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpStatus, setOtpStatus] = useState<
    | "idle"
    | "sending"
    | "sent"
    | "verifying"
    | "verified"
    | "expired"
    | "failed"
  >("idle");
  const [otpIdempotentReplay, setOtpIdempotentReplay] = useState(false);
  const otpSendingRef = useRef(false);
  const otpVerifyingRef = useRef(false);

  // Lock persistente (sessionStorage) que sobrevive a recargas:
  // marcado quando uma verificação está em curso para o `otpId` actual.
  const [otpProcessingLocked, setOtpProcessingLocked] = useState(false);
  const [otpExpired, setOtpExpired] = useState(false);
  const [otpNowTick, setOtpNowTick] = useState(0);
  const otpExpiryNotifiedRef = useRef(false);
  const [otpResendCooldown, setOtpResendCooldown] = useState(0); // cooldown em segundos; 0 = disponível

  // ===== Carteira Money do agricultor (STK Push do PIN) =====
  // Valor por defeito (45s) usado enquanto a configuração não é carregada, ou
  // se a API não responder — ver "unitel_wallet_timeout_seconds" em GET /settings.
  const DEFAULT_WALLET_TIMEOUT_SECONDS = 45;
  const [walletTimeoutSeconds, setWalletTimeoutSeconds] = useState(
    DEFAULT_WALLET_TIMEOUT_SECONDS,
  );
  const [walletDialogOpen, setWalletDialogOpen] = useState(false);
  const [walletStatus, setWalletStatus] = useState<
    "idle" | "connecting" | "awaiting_pin" | "paid" | "failed" | "timeout"
  >("idle");
  const walletStatusRef = useRef(walletStatus);
  useEffect(() => {
    walletStatusRef.current = walletStatus;
  }, [walletStatus]);
  const [walletConversationId, setWalletConversationId] = useState<
    string | null
  >(null);
  // Venda "pendente" criada ANTES do PIN ser pedido (ver initiateWalletPayment)
  // — sem isto o pagamento Unitel Money ficava sem qualquer ligação a pos_sales.
  const [walletSaleId, setWalletSaleId] = useState<string | null>(null);
  const [walletSaleCode, setWalletSaleCode] = useState<string | null>(null);
  const [walletSecondsLeft, setWalletSecondsLeft] = useState(
    DEFAULT_WALLET_TIMEOUT_SECONDS,
  );
  const [walletError, setWalletError] = useState<string | null>(null);
  /** Código e texto original da Unitel quando o pagamento não é concluído. */
  const [walletErrorDetail, setWalletErrorDetail] = useState<string | null>(null);
  const walletAbortRef = useRef<{ aborted: boolean }>({ aborted: false });
  // Pagamento parcelar: venda criada no servidor (POST /vendas) e paga em
  // parcelas de até 50.000 Kz, no máximo 3 por dia (regras no backend).
  const [vendaActual, setVendaActual] = useState<VendaDto | null>(null);
  const [planoOpen, setPlanoOpen] = useState(false);
  const [planoBusy, setPlanoBusy] = useState(false);
  const [walletValor, setWalletValor] = useState(0);

  // Avisa o ShiftGate sempre que há uma venda em curso — carrinho com itens,
  // a processar, ou à espera de confirmação/PIN/OTP — para poder bloquear o
  // fecho do turno a meio de uma venda e não fechar sozinho ao detectar o
  // separador/browser a fechar.
  const saleActivity =
    cart.length > 0 ||
    processing ||
    confirmOpen ||
    otpDialogOpen ||
    walletDialogOpen;
  useEffect(() => {
    onSaleActivityChange?.(saleActivity);
  }, [saleActivity, onSaleActivityChange]);

  const walletTimeoutSetting = useSetting("unitel_wallet_timeout_seconds");
  useEffect(() => {
    if (typeof walletTimeoutSetting === "number" && walletTimeoutSetting > 0) {
      setWalletTimeoutSeconds(walletTimeoutSetting);
    }
  }, [walletTimeoutSetting]);
  useEffect(() => {
    if (!walletDialogOpen || walletStatus !== "awaiting_pin") return;
    const t = setInterval(() => {
      setWalletSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [walletDialogOpen, walletStatus]);
  useEffect(() => {
    if (walletStatus === "awaiting_pin" && walletSecondsLeft === 0) {
      setWalletStatus("timeout");
      // Continua a consultar: se a Unitel responder depois (falha ou pagamento),
      // o ecrã passa a mostrar o resultado final.
      toast.error("Agricultor não confirmou o PIN da carteira Money a tempo.");
      // O pedido expira no servidor e deixa de contar para o limite diário.
      // A venda continua em aberto: pode pedir-se o PIN de novo.
      if (vendaActual) {
        vendasApi.obter(vendaActual.id).then(setVendaActual).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletSecondsLeft, walletStatus]);

  useEffect(() => {
    if (!otpDialogOpen) return;
    const t = setInterval(() => setOtpNowTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [otpDialogOpen]);

  // Cooldown do botão "Reenviar SMS"
  useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const t = setInterval(() => {
      setOtpResendCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [otpResendCooldown]);

  const otpSecondsLeft = otpExpiresAt
    ? Math.max(
        0,
        Math.floor((new Date(otpExpiresAt).getTime() - Date.now()) / 1000),
      )
    : 0;
  void otpNowTick;
  // Detecta expiração e dispara aviso/bloqueio automático uma única vez
  useEffect(() => {
    if (!otpDialogOpen || !otpExpiresAt) return;
    if (otpSecondsLeft === 0 && !otpExpired) {
      setOtpExpired(true);
      setOtpStatus("expired");
      clearOtpIdempotencyKey(otpId);
      if (!otpExpiryNotifiedRef.current) {
        otpExpiryNotifiedRef.current = true;
        toast.error(
          'O código OTP expirou. Clique em "Reenviar SMS" para gerar um novo.',
          { duration: 8000 },
        );
      }
    }
  }, [otpSecondsLeft, otpDialogOpen, otpExpiresAt, otpExpired, otpId]);

  // Estado adicional vindo do backend (tentativas restantes, etc.)
  const [otpAttemptsLeft, setOtpAttemptsLeft] = useState<number | null>(null);

  // Hidrata o lock de processamento ao montar / quando otpId muda
  // (permite que um refresh durante a verificação mantenha o botão bloqueado).
  useEffect(() => {
    if (!otpId) {
      setOtpProcessingLocked(false);
      return;
    }
    try {
      const v = sessionStorage.getItem(`pos_otp_processing_${otpId}`);
      setOtpProcessingLocked(!!v);
    } catch {
      /* noop */
    }
  }, [otpId]);

  // Polling do estado do OTP no backend para reflectir em tempo real
  // alterações feitas pelas edge functions (verificado/expirado/falhado).
  useEffect(() => {
    if (!otpDialogOpen || !otpId) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const data = await vendasApi.estadoOtp(otpId);
        if (cancelled) return;

        if (typeof data.attempts_left === "number")
          setOtpAttemptsLeft(data.attempts_left);

        const remote = data.status as string;
        // Não sobrepor estados terminais locais (verifying/verified/sending)
        if (otpVerifyingRef.current || otpSendingRef.current) return;

        if ((remote === "usado" || remote === "verificado") && otpStatus !== "verified") {
          setOtpStatus("verified");
          clearOtpIdempotencyKey(otpId);
          toast.success("OTP verificado pelo backend.");
        } else if (remote === "expirado" && !otpExpired) {
          setOtpExpired(true);
          setOtpStatus("expired");
          setOtpExpiresAt(null);
          clearOtpIdempotencyKey(otpId);
          if (!otpExpiryNotifiedRef.current) {
            otpExpiryNotifiedRef.current = true;
            toast.error("Código OTP expirou (sincronizado com servidor).", {
              duration: 8000,
            });
          }
        } else if (remote === "bloqueado" && otpStatus !== "failed") {
          setOtpStatus("failed");
          clearOtpIdempotencyKey(otpId);
          toast.error(
            "OTP bloqueado por demasiadas tentativas. Gere um novo código.",
          );
        }
      } catch {
        // silenciar erros transientes de polling
      }
    };

    poll();
    const t = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [otpDialogOpen, otpId, otpStatus, otpExpired]);

  // sendOtp e verifyOtpAndPay são definidos após processSale (mais abaixo no ficheiro).

  // Reset automático do bloqueio PATEC quando muda o produtor,
  // o carrinho fica vazio ou os itens do carrinho mudam — evita
  // que um aviso antigo fique preso na UI.
  const farmerId = farmer?.code ?? null;
  const farmerPatecCode = farmer?.patec_code ?? null;
  const cartSignature = cart
    .map((c) => `${c.product.id}:${c.quantity}`)
    .join("|");
  useEffect(() => {
    if (patecBlock) setPatecBlock(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmerId, cartSignature]);

  // Toggle fullscreen API — com fallback para terminais sem suporte (ex: WebView Kwanza)
  const toggleFullscreen = useCallback(
    async (enable?: boolean) => {
      // O vendedor só trabalha em modo kiosk — nunca sai dele.
      const shouldEnable = shiftContext ? true : (enable ?? !kioskMode);
      const fullscreenSupported =
        typeof document !== "undefined" &&
        (document.fullscreenEnabled ??
          (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled ??
          false);
      try {
        if (fullscreenSupported) {
          if (shouldEnable && !document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          } else if (!shouldEnable && document.fullscreenElement) {
            await document.exitFullscreen();
          }
        }
      } catch {
        /* Fullscreen API indisponível — segue para overlay puro */
      }
      setKioskMode(shouldEnable);
    },
    [kioskMode, shiftContext],
  );

  // Sync kiosk state when user exits fullscreen via browser (Esc on fullscreen)
  // (só para o dono — o vendedor continua no kiosk, ver o efeito seguinte).
  useEffect(() => {
    if (shiftContext) return;
    const handler = () => {
      // Só sincroniza quando o fullscreen API está em uso; ignora em terminais sem suporte
      if (
        document.fullscreenEnabled &&
        !document.fullscreenElement &&
        kioskMode
      ) {
        setKioskMode(false);
      }
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, [kioskMode, shiftContext]);

  // Vendedor: o terminal abre sempre em kiosk. O browser só deixa entrar em
  // ecrã inteiro com um gesto do utilizador, por isso pede-o no primeiro
  // clique/tecla — e outra vez se ele sair do ecrã inteiro com Esc. A
  // sobreposição kiosk mantém-se em qualquer caso.
  useEffect(() => {
    if (!shiftContext) return;
    setKioskMode(true);
    if (!document.fullscreenEnabled) return;
    const enter = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {
          /* recusado pelo browser — a sobreposição kiosk continua */
        });
      }
    };
    window.addEventListener("pointerdown", enter);
    window.addEventListener("keydown", enter);
    return () => {
      window.removeEventListener("pointerdown", enter);
      window.removeEventListener("keydown", enter);
    };
  }, [shiftContext]);

  // Kiosk keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Inside input fields: Enter submits context, Escape blurs
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        if (e.key === "Escape") {
          e.preventDefault();
          (e.target as HTMLElement).blur();
        }
        // F-keys still work from inputs
        if (!e.key.startsWith("F")) return;
      }

      switch (e.key) {
        case "F1":
          e.preventDefault();
          farmerSearchRef.current?.focus();
          break;
        case "F2":
          e.preventDefault();
          productSearchRef.current?.focus();
          break;
        case "F3":
          e.preventDefault();
          if (cart.length > 0 && farmer && supplierHasSeries !== false)
            setConfirmOpen(true);
          break;
        case "F4":
          e.preventDefault();
          if (cart.length > 0) {
            setCart([]);
            toast.info("Carrinho limpo");
          }
          break;
        case "F5":
          e.preventDefault();
          if (!shiftContext) toggleFullscreen();
          break;
        case "Enter":
          // If not in an input and cart is ready, open payment
          if (
            !(e.target instanceof HTMLInputElement) &&
            !(e.target instanceof HTMLTextAreaElement)
          ) {
            if (
              cart.length > 0 &&
              farmer &&
              !confirmOpen &&
              supplierHasSeries !== false
            ) {
              e.preventDefault();
              setConfirmOpen(true);
            }
          }
          break;
        case "Escape":
          e.preventDefault();
          if (confirmOpen) setConfirmOpen(false);
          else if (kioskMode && !shiftContext) toggleFullscreen(false);
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    cart,
    farmer,
    kioskMode,
    confirmOpen,
    toggleFullscreen,
    shiftContext,
    supplierHasSeries,
  ]);

  // Empresa e catálogo vêm da sessão do portal (dono ou vendedor com turno).
  useEffect(() => {
    supplierPortalApi
      .me()
      .then(({ supplier }) => {
        setSuppliers([{ id: supplier.id, name: supplier.name, nif: supplier.nif ?? undefined }]);
        setSelectedSupplierId(supplier.id);
      })
      .catch((e) => toast.error("Não foi possível carregar a empresa", { description: getErrorMessage(e) }));
  }, []);

  const loadProducts = useCallback(() => {
    supplierPortalApi
      .products()
      .then((list) =>
        setProducts(
          list
            .filter((p) => p.status === "disponivel")
            .map((p) => ({
              id: p.id,
              name: p.name,
              category: p.category?.name ?? p.patec_category ?? "Outros",
              unit: p.unit,
              price: Number(p.price),
              // Só o que se pode vender: stock − reservado em vendas por pagar.
              stock: Number(p.available_stock ?? p.stock),
              min_stock: Number(p.min_stock),
              patec_number: p.patec?.legacy_number ?? null,
              max_per_farmer_per_season: p.max_per_farmer_per_season,
              iva_rate: Number(p.iva_rate),
              supplier_id: p.supplier_id,
            })),
        ),
      )
      .catch((e) => toast.error("Não foi possível carregar os produtos", { description: getErrorMessage(e) }));
  }, []);

  useEffect(() => {
    if (selectedSupplierId) loadProducts();
  }, [selectedSupplierId, loadProducts]);

  // Autocomplete suggestions as user types (search logic in src/lib/farmerSearch.ts)
  useEffect(() => {
    const q = farmerSearch.trim();
    if (farmer) {
      setFarmerSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    if (!shouldSearch(q)) {
      setFarmerSuggestions([]);
      setShowSuggestions(false);
      setFarmerHasMore(false);
      setFarmerTotalCount(null);
      return;
    }
    const timeout = setTimeout(async () => {
      try {
        // A API pesquisa por código, BI, telefone ou nome (até 10 resultados).
        const rows = (await vendasApi.produtores(q)).map(produtorParaFarmer);
        setFarmerSuggestions(rows);
        setShowSuggestions(rows.length > 0);
        setFarmerTotalCount(rows.length);
        setFarmerHasMore(false);
      } catch (e) {
        setFarmerSuggestions([]);
        setShowSuggestions(false);
        toast.error(getErrorMessage(e));
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [farmerSearch, farmer]);

  // A API devolve os 10 melhores resultados; refinar a pesquisa para mais.
  const loadMoreFarmerSuggestions = async () => {
    setFarmerHasMore(false);
  };

  /**
   * PATEC (disponibilidade e época), itens do PATEC ligados aos produtos
   * desta empresa, compras da época e série de facturação — tudo da API.
   */
  const loadFarmerContext = async (f: Farmer): Promise<PatecItemFull[]> => {
    const ctx = await vendasApi.contexto(f.id);
    setFarmerBalance(ctx.produtor.saldo_disponivel);
    setLimitesHoje(ctx.produtor.limites_hoje ?? null);
    setSupplierHasSeries(ctx.pode_facturar);
    if (!ctx.pode_facturar && ctx.motivo_sem_factura) {
      toast.error(`Não é possível vender: ${ctx.motivo_sem_factura}.`);
    }
    const items: PatecItemFull[] = ctx.itens_patec.map((i) => ({
      id: i.id,
      name: i.nome,
      category: i.categoria ?? "",
      patec_number: f.patec,
      base_quantity: i.quantidade_base,
      unit: i.unidade,
      product_id: i.produto_id,
      recommended_qty: i.quantidade_recomendada,
    }));
    setPatecItems(items);
    setSeasonPurchases(ctx.compras_epoca ?? {});
    if (ctx.patec.disponivel) {
      setPatecBlock(null);
      setPatecValidity(
        ctx.patec.validade
          ? {
              code: ctx.patec.validade.codigo,
              patecName: ctx.patec.validade.nome,
              seasonName: ctx.patec.validade.epoca,
              endDate: ctx.patec.validade.fim,
            }
          : null,
      );
    } else if (ctx.patec.bloqueio) {
      const b = ctx.patec.bloqueio;
      setPatecValidity(null);
      setPatecBlock({
        reason: b.motivo as PatecBlockReason,
        title: b.titulo,
        message: b.mensagem,
        hint: b.dica,
        patecName: b.patec ?? undefined,
        nextSeason: b.proxima_epoca ? { name: b.proxima_epoca.nome, start_date: b.proxima_epoca.inicio } : undefined,
        lastSeason: b.ultima_epoca ? { name: b.ultima_epoca.nome, end_date: b.ultima_epoca.fim } : undefined,
      });
    }
    return ctx.patec.disponivel ? items : [];
  };

  const isSimBlocked = (status: string | null | undefined) =>
    status === "Barrado" || status === "Removido";

  const simStatusReason = (
    status: string | null | undefined,
  ): { title: string; reason: string; recomendacao: string } | null => {
    switch (status) {
      case "Barrado":
        return {
          title: "Cartão SIM Barrado",
          reason:
            "O cartão SIM do produtor encontra-se barrado pela operadora ou foi bloqueado administrativamente por irregularidade detectada na reconciliação.",
          recomendacao:
            "Encaminhe o produtor ao gestor de incentivos para regularização antes de qualquer compra.",
        };
      case "Removido":
        return {
          title: "Cartão SIM Removido",
          reason:
            "O cartão SIM foi removido do registo do produtor (cancelamento, perda, devolução ou substituição não concluída).",
          recomendacao:
            "É necessário registar/substituir o SIM e reactivar o cadastro antes de processar pagamentos.",
        };
      case "Pré desactivado":
        return {
          title: "Cartão SIM Pré desactivado",
          reason:
            "O SIM está marcado para desactivação iminente. As vendas ainda são permitidas, mas serão bloqueadas após confirmação.",
          recomendacao:
            "Confirme com o produtor antes de finalizar a transação.",
        };
      default:
        return null;
    }
  };

  // Os destinatários (gestores) são escolhidos pela API ao reportar o SIM.
  const loadManagers = async () => {
    setManagers([]);
    setManagersLoading(false);
  };

  const filteredManagers =
    managerRoleFilter === "__all__"
      ? managers
      : managers.filter((m) => m.role === managerRoleFilter);

  const availableManagerRoles = Array.from(
    new Set(managers.map((m) => m.role)),
  ).sort();

  const contactarGestor = async (f: Farmer) => {
    const r = simStatusReason(f.sim_status);
    if (!r) return;
    setContactingManager(true);
    try {
      // A API escolhe os destinatários (gestores de pagamentos), envia a
      // notificação e regista a ocorrência — o POS só indica o agricultor.
      const res = await supplierPortalApi.reportSimBlocked({ farmer_code: f.code, reason: r.reason });
      toast.success(`${res.recipients} gestor(es) notificado(s)`, {
        description: `Ocorrência do agricultor ${f.code} enviada via sino in-app.`,
      });
    } catch (e) {
      toast.error("Não foi possível notificar os gestores", {
        description: getErrorMessage(e),
      });
    } finally {
      setContactingManager(false);
    }
  };

  const selectFarmerFromSuggestion = async (f: Farmer) => {
    setFarmer(f);
    setFarmerSearch(f.code);
    setShowSuggestions(false);
    setFarmerSuggestions([]);
    setCart([]);
    setVendaActual(null);
    setPatecItems([]);
    setSeasonPurchases({});
    setPatecBlock(null);
    setPatecValidity(null);
    setFarmerBalance(Number(f.saldo_final ?? 0));
    setLimitesHoje(null);

    if (isSimBlocked(f.sim_status)) {
      const r = simStatusReason(f.sim_status);
      toast.error(`⛔ ${r?.title} — ${f.full_name} (${f.code})`, {
        description: r?.reason,
        duration: 8000,
      });
      setFarmerBalance(0);
      return;
    }
    // Outros bloqueios decididos pela API (produtor suspenso, sem telefone válido…).
    if (f.bloqueio) {
      toast.error(f.bloqueio, { duration: 8000 });
      setFarmerBalance(0);
      return;
    }

    // Pagamento parcelar: um produtor só tem uma venda em aberto. Se já
    // existir, o POS mostra o plano para continuar a pagar em vez do carrinho.
    if (f.venda_em_aberto) {
      if (!f.venda_em_aberto.deste_fornecedor) {
        toast.error(
          "Este produtor tem uma venda em aberto noutro fornecedor. Só pode comprar depois de a concluir.",
        );
        return;
      }
      try {
        const aberta = await vendasApi.emAberto(f.id);
        if (aberta.data) {
          setVendaActual(aberta.data);
          setPlanoOpen(true);
          toast.info(`Venda ${aberta.data.codigo} em aberto: continue o pagamento.`);
          return;
        }
      } catch (e) {
        toast.error(getErrorMessage(e));
        return;
      }
    }

    let items: PatecItemFull[] = [];
    try {
      items = await loadFarmerContext(f);
    } catch (e) {
      toast.error("Não foi possível carregar o PATEC do produtor", { description: getErrorMessage(e) });
      return;
    }
    if (Number(f.saldo_final ?? 0) <= 0) {
      toast.warning("Saldo insuficiente.");
      return;
    }
    if (items.length === 0 && !f.patec) {
      toast.error(`${f.full_name} não tem PATEC atribuído. Não é possível efectuar venda.`);
      return;
    }
    if (f.sim_status === "Pré desactivado") {
      toast.warning(
        `Atenção: cartão SIM em estado "Pré desactivado". Confirme antes de finalizar.`,
      );
    }
    toast.success(`Produtor identificado: ${f.full_name}`);
    // Prefill do carrinho é tratado pelo useEffect [farmer?.code, patecItems, products].
  };

  const searchFarmer = async () => {
    if (!farmerSearch.trim()) return;
    const query = farmerSearch.trim();
    setShowSuggestions(false);
    let found: Farmer | null = null;
    try {
      const rows = await vendasApi.produtores(query);
      const exact = rows.find((r) => r.codigo.toLowerCase() === query.toLowerCase());
      found = exact || rows[0] ? produtorParaFarmer(exact ?? rows[0]) : null;
    } catch (e) {
      toast.error(getErrorMessage(e));
      return;
    }

    if (found) {
      await selectFarmerFromSuggestion(found);
    } else {
      toast.error(
        "Produtor não encontrado. Verifique o código, BI, telefone ou nome e tente novamente.",
      );
      setFarmer(null);
      setPatecBlock(null);
      setPatecValidity(null);
    }
  };

  /** Quantidade recomendada de um item PATEC — definida directamente pelo Pacote Tecnológico. */
  const computeRecommendedQty = (item: PatecItemFull): number => item.recommended_qty;

  /** Encontra o produto do fornecedor que corresponde a um item do PATEC (match por nome). */
  const findProductForPatecItem = (
    item: PatecItemFull,
  ): Product | undefined => {
    return item.product_id ? products.find((p) => p.id === item.product_id) : undefined;
  };

  /** Pré-popula o carrinho com todos os itens do PATEC, nas quantidades definidas. */
  const prefillCartFromPatec = (items: PatecItemFull[]) => {
    const newCart: CartItem[] = [];
    let cartCost = 0;
    let cutByBalance = 0;
    let missingQty = 0;
    let missingProduct = 0;
    for (const item of items) {
      const product = findProductForPatecItem(item);
      if (!product) {
        missingProduct++;
        continue;
      }
      const qty = computeRecommendedQty(item);
      if (qty <= 0) {
        missingQty++;
        continue;
      }
      const stockCap = Math.max(0, product.stock);
      let finalQty = Math.min(qty, stockCap);
      // Nunca passa do saldo de incentivo: o que não cabe fica de fora.
      const unitCost = product.price * (1 + product.iva_rate / 100);
      if (unitCost > 0) {
        const room = farmerBalance - cartCost;
        const byBalance = Number.isInteger(qty) ? Math.floor(room / unitCost) : Math.floor((room / unitCost) * 100) / 100;
        if (byBalance < finalQty) {
          finalQty = Math.max(0, byBalance);
          cutByBalance++;
        }
      }
      if (finalQty <= 0) continue;
      cartCost += finalQty * unitCost;
      const existing = newCart.find((c) => c.product.id === product.id);
      if (existing) {
        existing.quantity = Math.min(existing.quantity + finalQty, stockCap);
        existing.recommendedQty += qty;
      } else {
        newCart.push({ product, quantity: finalQty, recommendedQty: qty });
      }
    }
    setCart(newCart);
    if (cutByBalance > 0) {
      toast.warning(
        `O saldo de incentivo não cobre todo o PATEC: ${cutByBalance} item(s) foram reduzidos ou retirados do carrinho.`,
      );
    }
    if (missingQty > 0) {
      toast.warning(
        `${missingQty} item(s) do PATEC sem quantidade base configurada. Contacte o administrador.`,
      );
    }
    if (missingProduct > 0) {
      toast.info(
        `${missingProduct} item(s) do PATEC sem produto correspondente neste fornecedor.`,
      );
    }
  };

  /**
   * Auto-reset e auto-prefill do carrinho quando o agricultor muda na mesma sessão.
   * Garante que:
   *  - Ao limpar o agricultor (logout/nova venda), o carrinho fica vazio.
   *  - Ao trocar de agricultor, os itens do anterior são removidos antes do prefill.
   *  - Se os produtos do fornecedor carregarem depois do PATEC (race), o prefill é
   *    re-aplicado assim que ambos estiverem disponíveis.
   * Só corre uma vez por código de agricultor (evita esmagar edições manuais do operador).
   */
  useEffect(() => {
    const code = farmer?.code ?? null;
    if (code !== lastPrefilledFarmerRef.current) {
      // Mudou o agricultor (ou foi removido) → limpar carrinho do anterior.
      setCart([]);
      lastPrefilledFarmerRef.current = null;
    }
    if (!farmer || !code) return;
    if (patecItems.length === 0 || products.length === 0) return;
    if (lastPrefilledFarmerRef.current === code) return;
    lastPrefilledFarmerRef.current = code;
    prefillCartFromPatec(patecItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmer?.code, patecItems, products]);

  const getAvailableProducts = () => {
    if (!farmer) return [];
    return products.filter((p) => {
      // Filter by PATEC eligibility
      if (p.patec_number && farmer.patec && p.patec_number !== farmer.patec)
        return false;
      if (p.patec_number && !farmer.patec) return false;
      // Filter by search
      if (
        productSearch &&
        !p.name.toLowerCase().includes(productSearch.toLowerCase())
      )
        return false;
      // Produtos com baixo stock ou esgotados continuam a aparecer (visíveis
      // mas desactivados para venda) — não devem desaparecer da lista.
      return true;
    });
  };

  const getRemainingLimit = (product: Product) => {
    if (!product.max_per_farmer_per_season) return Infinity;
    const purchased = seasonPurchases[product.id] || 0;
    const inCart = cart.find((c) => c.product.id === product.id)?.quantity || 0;
    return product.max_per_farmer_per_season - purchased - inCart;
  };


  const addToCart = (product: Product) => {
    if (farmerBalance <= 0) {
      toast.error(
        "Compra bloqueada — este produtor não tem saldo de incentivo disponível.",
      );
      return;
    }
    // Só produtos do PATEC do agricultor são permitidos
    const patecItem = patecItems.find((i) => i.product_id === product.id);
    if (!patecItem) {
      toast.error(
        `"${product.name}" não pertence ao pacote tecnológico deste produtor.`,
      );
      return;
    }
    const recommendedQty = computeRecommendedQty(patecItem);
    if (recommendedQty <= 0) {
      toast.error(
        `Item "${product.name}" sem quantidade base configurada. Contacte o administrador.`,
      );
      return;
    }
    const currentCartTotal = cart.reduce(
      (sum, c) =>
        sum + c.product.price * c.quantity * (1 + c.product.iva_rate / 100),
      0,
    );
    const itemTotal = product.price * (1 + product.iva_rate / 100);
    if (currentCartTotal + itemTotal > farmerBalance) {
      toast.error("Saldo insuficiente.");
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity >= existing.recommendedQty) {
          toast.error(
            `Quantidade máxima do PATEC atingida (${existing.recommendedQty} ${product.unit}).`,
          );
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [...prev, { product, quantity: 1, recommendedQty }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const newQty = Math.round((c.quantity + delta) * 100) / 100;
          if (newQty <= 0) return c;
          if (delta > 0) {
            if (newQty > c.recommendedQty) {
              toast.error(
                `Quantidade máxima do PATEC atingida (${c.recommendedQty} ${c.product.unit}).`,
              );
              return c;
            }
            const currentCartTotal = prev.reduce(
              (sum, item) =>
                sum +
                item.product.price *
                  item.quantity *
                  (1 + item.product.iva_rate / 100),
              0,
            );
            const itemCost = c.product.price * (1 + c.product.iva_rate / 100);
            if (currentCartTotal + itemCost > farmerBalance) {
              toast.error("Saldo de incentivo insuficiente");
              return c;
            }
          }
          return { ...c, quantity: newQty };
        })
        .filter((c) => c.quantity > 0);
    });
  };

  /**
   * Quantidade escrita à mão no carrinho. Acima do permitido (PATEC, stock ou
   * saldo) fica no máximo possível, com aviso. O servidor volta a validar tudo.
   */
  const setQuantity = (productId: string, requested: number) => {
    setCart((prev) => {
      const line = prev.find((c) => c.product.id === productId);
      if (!line) return prev;

      const unitCost = line.product.price * (1 + line.product.iva_rate / 100);
      const othersTotal = prev.reduce(
        (sum, c) =>
          c.product.id === productId
            ? sum
            : sum + c.product.price * c.quantity * (1 + c.product.iva_rate / 100),
        0,
      );
      const byBalance = unitCost > 0 ? Math.floor(((farmerBalance - othersTotal) / unitCost) * 100) / 100 : Infinity;
      const limits = [
        { max: line.recommendedQty, msg: `Quantidade máxima do PATEC: ${line.recommendedQty} ${line.product.unit}.` },
        { max: Math.max(0, line.product.stock), msg: `Stock disponível: ${line.product.stock} ${line.product.unit}.` },
        { max: byBalance, msg: "Saldo de incentivo insuficiente para essa quantidade." },
      ];
      const tightest = limits.reduce((a, b) => (b.max < a.max ? b : a));

      let qty = requested;
      if (qty > tightest.max) {
        qty = tightest.max;
        if (qty <= 0) {
          toast.error(tightest.msg);
          return prev;
        }
        toast.error(`${tightest.msg} Ficou ${String(qty).replace(".", ",")}.`);
      }
      return prev.map((c) => (c.product.id === productId ? { ...c, quantity: qty } : c));
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const cartSubtotal = cart.reduce(
    (sum, c) => sum + c.product.price * c.quantity,
    0,
  );
  const cartIva = cart.reduce(
    (sum, c) => sum + (c.product.price * c.quantity * c.product.iva_rate) / 100,
    0,
  );
  const cartTotal = cartSubtotal + cartIva;

  // A venda é criada no servidor (POST /vendas) — ver initiateWalletPayment.

  // ===== OTP helpers =====

  /** Remove a chave de idempotência e o lock de processamento do sessionStorage para o OTP indicado. */
  const clearOtpIdempotencyKey = (id: string | null) => {
    if (!id) return;
    try {
      sessionStorage.removeItem(`pos_otp_idem_${id}`);
      sessionStorage.removeItem(`pos_otp_processing_${id}`);
    } catch {
      /* sessionStorage indisponível */
    }
    setOtpProcessingLocked(false);
  };

  /** Marca o OTP como "em processamento" — sobrevive a refresh da página. */
  const markOtpProcessing = (id: string | null) => {
    if (!id) return;
    try {
      sessionStorage.setItem(`pos_otp_processing_${id}`, String(Date.now()));
    } catch {
      /* noop */
    }
    setOtpProcessingLocked(true);
  };

  const sendOtp = async () => {
    if (otpSendingRef.current || otpVerifyingRef.current) {
      toast.info("Operação OTP em curso. Aguarde…");
      return;
    }
    if (!farmer || !selectedSupplierId) return;
    if (!farmer.phone) {
      toast.error("Agricultor sem telefone — pagamento por OTP indisponível.");
      return;
    }
    // Se houver OTP anterior pendente, limpar a chave de idempotência órfã
    if (otpId) {
      clearOtpIdempotencyKey(otpId);
      // Limpar também marca de processamento do OTP anterior
      try {
        sessionStorage.removeItem(`pos_otp_processing_${otpId}`);
      } catch {
        /* noop */
      }
    }
    otpSendingRef.current = true;
    setOtpSending(true);
    setOtpStatus("sending");
    // Limpar TODOS os estados locais do OTP anterior
    setOtpCode("");
    setOtpExpired(false);
    setOtpIdempotentReplay(false);
    setOtpAttemptsLeft(null);
    setOtpProcessingLocked(false);
    setOtpId(null);
    setOtpExpiresAt(null);
    setOtpMaskedPhone("");
    otpExpiryNotifiedRef.current = false;
    try {
      // O servidor recalcula o total do carrinho (preços, IVA, saldo, stock,
      // PATEC) e envia o código por SMS para o telefone do produtor.
      const data = await vendasApi.enviarOtp(
        farmer.id,
        cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
      );
      setOtpAttemptsLeft(data.attempts_left);
      setOtpId(data.otp_id);
      setOtpExpiresAt(data.expires_at);
      setOtpMaskedPhone(data.masked_phone || "");
      // Idempotência: gerar (ou reusar) chave estável por otp_id e persistir
      // em sessionStorage para resistir a recargas/duplo-clique.
      try {
        const storageKey = `pos_otp_idem_${data.otp_id}`;
        if (!sessionStorage.getItem(storageKey)) {
          const k =
            (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ||
            `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          sessionStorage.setItem(storageKey, k);
        }
      } catch {
        /* sessionStorage indisponível */
      }
      setConfirmOpen(false);
      setOtpDialogOpen(true);
      setOtpStatus("sent");
      setOtpResendCooldown(60); // 60s cooldown após envio bem-sucedido
      if (data.sms_sent) {
        toast.success(`SMS enviado para ${data.masked_phone}.`);
      } else {
        toast.warning("O SMS não foi enviado. O código ficou registado no servidor (modo temporário).");
      }
    } catch (e) {
      toast.error((e as Error)?.message || "Erro ao enviar OTP.");
      setOtpStatus("failed");
    } finally {
      otpSendingRef.current = false;
      setOtpSending(false);
    }
  };

  const verifyOtpAndPay = async () => {
    if (otpVerifyingRef.current || otpSendingRef.current) {
      toast.info("Operação OTP em curso. Aguarde…");
      return;
    }
    // Lock persistente: se já existe uma verificação em curso para este OTP
    // (mesmo após refresh), recusar nova tentativa.
    if (otpId) {
      try {
        if (sessionStorage.getItem(`pos_otp_processing_${otpId}`)) {
          toast.info(
            "Verificação já em curso para este OTP. Aguarde a conclusão…",
          );
          setOtpProcessingLocked(true);
          return;
        }
      } catch {
        /* noop */
      }
    }
    if (otpExpired || otpSecondsLeft === 0) {
      toast.error("Código expirado. Solicite um novo SMS antes de continuar.");
      return;
    }
    if (!otpId || !/^\d{6}$/.test(otpCode)) {
      toast.error("Introduza o código de 6 dígitos.");
      return;
    }
    otpVerifyingRef.current = true;
    setOtpVerifying(true);
    setOtpStatus("verifying");
    markOtpProcessing(otpId);

    try {
      // Idempotência: reutiliza chave gerada no sendOtp (resiste a refresh/duplo-clique).
      let idempotency_key: string | null = null;
      try {
        const storageKey = `pos_otp_idem_${otpId}`;
        idempotency_key = sessionStorage.getItem(storageKey);
        if (!idempotency_key) {
          idempotency_key =
            (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ||
            `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          sessionStorage.setItem(storageKey, idempotency_key);
        }
      } catch {
        /* sessionStorage indisponível */
      }

      void idempotency_key;
      let verified;
      try {
        verified = await vendasApi.verificarOtp(otpId, otpCode);
      } catch (e) {
        const codigo = e instanceof VendaError ? e.codigo : null;
        toast.error((e as Error).message || "Código inválido.");
        if (codigo === "otp_incorreto") {
          // Ainda há tentativas: o operador pode corrigir o código.
          vendasApi.estadoOtp(otpId).then((o) => setOtpAttemptsLeft(o.attempts_left)).catch(() => {});
          setOtpCode("");
          setOtpStatus("sent");
          try {
            sessionStorage.removeItem(`pos_otp_processing_${otpId}`);
          } catch {
            /* noop */
          }
          setOtpProcessingLocked(false);
          return;
        }
        if (codigo === "otp_expirado" || codigo === "otp_bloqueado" || codigo === "otp_usado") {
          setOtpExpired(true);
          setOtpExpiresAt(null);
          setOtpStatus("expired");
          clearOtpIdempotencyKey(otpId);
          return;
        }
        throw e;
      }
      const verifiedOtpId = verified.otp_id;
      setOtpStatus("verified");
      setOtpDialogOpen(false);
      // Limpa chave de idempotência — o OTP foi consumido.
      clearOtpIdempotencyKey(otpId);
      setOtpId(null);
      setOtpCode("");
      // Em vez de criar a venda imediatamente, dispara o STK Push da carteira Money
      // para o agricultor introduzir o PIN. A venda só é gravada após confirmação.
      // Sem pagamento manual de recurso: se o telefone deixou de existir entre o
      // envio e a verificação do OTP (caso raro), a venda não avança.
      if (farmer?.phone) {
        await initiateWalletPayment(verifiedOtpId);
      } else {
        toast.error(
          "Agricultor sem telefone — não é possível processar o pagamento pela carteira Money.",
        );
      }
    } catch (e) {
      toast.error((e as Error)?.message || "Erro ao validar OTP.");
      setOtpStatus("failed");
      // Erro de rede: limpa apenas o lock de processamento para permitir nova tentativa
      // idempotente (chave de idempotência mantém-se em sessionStorage).
      if (otpId) {
        try {
          sessionStorage.removeItem(`pos_otp_processing_${otpId}`);
        } catch {
          /* noop */
        }
      }
      setOtpProcessingLocked(false);
    } finally {
      otpVerifyingRef.current = false;
      setOtpVerifying(false);
    }
  };

  // ===== Carteira Money do agricultor — STK Push do PIN =====

  /** Máscara de telefone: mostra prefixo +244 e últimos 3 dígitos. */
  const maskPhone = (phone: string | null | undefined): string => {
    if (!phone) return "";
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 4) return phone;
    const last3 = digits.slice(-3);
    return `+244 9XX XXX ${last3}`;
  };

  /** Dados da factura impressa a partir da venda concluída (servidor). */
  const mostrarFacturaDaVenda = async (v: VendaDto) => {
    const supplierData = suppliers.find((s) => s.id === v.fornecedor_id);
    const info: InvoiceData = {
      sale_code: v.codigo,
      invoice_number: v.factura.numero ?? undefined,
      invoice_id: v.factura.id ?? undefined,
      document_type: "FR",
      created_at: v.criada_em ?? new Date().toISOString(),
      farmer_name: v.produtor.nome,
      farmer_code: v.produtor.codigo,
      farmer_phone: farmer?.phone ?? null,
      patec_number: farmer?.patec ?? null,
      patec_code: farmer?.patec_code ?? null,
      patec_valid_until: patecValidity?.endDate ?? null,
      supplier_name: supplierData?.name,
      supplier_nif: supplierData?.nif,
      subtotal: v.subtotal,
      iva_total: v.iva,
      total: v.total,
      payment_method: "unitel_money",
      payment_status: v.estado === "pago" ? "pago" : "parcial",
      items: v.itens.map((i) => ({
        product_name: i.nome,
        quantity: i.quantidade,
        unit_price: i.preco_unitario,
        iva_rate: i.iva_taxa,
        iva_amount: i.iva,
        line_total: i.total,
      })),
    };
    // Documento fiscal real (FR emitida pela API, com o QR da AGT).
    try {
      // Venda paga em vários dias: o último documento é o recibo de hoje; senão, a FR.
      const ultimo = v.documentos?.length ? v.documentos[v.documentos.length - 1] : undefined;
      const fr = await vendasApi.factura(v.id, ultimo?.id);
      // Modelo único: a factura do kiosk sai dos mesmos dados que no portal e no backoffice.
      setInvoiceData({ ...invoiceDataFromFactura(fr), patec_valid_until: info.patec_valid_until });
      setInvoiceQR(fr.qr_payload ?? "");
    } catch {
      // A FR é emitida logo a seguir ao último pagamento; até lá mostra-se a venda.
      setInvoiceData(info);
      setInvoiceQR("");
    }
    setLastSaleCode(v.codigo);
    setLastSaleId(v.id);
    setPaymentStatus("paid");
    setConfirmOpen(false);
    setReceiptOpen(true);
  };

  /**
   * Pede o PIN da próxima parcela. Na primeira vez cria a venda no servidor
   * (preços, totais, saldo e stock validados lá), que emite a FT a seguir.
   * O valor de cada parcela é o máximo permitido (50.000 Kz ou o que falta).
   */
  const initiateWalletPayment = async (verifiedOtpId?: string) => {
    if (!farmer || !farmer.phone) return;
    setWalletConversationId(null);
    setWalletError(null);
    setWalletErrorDetail(null);
    setWalletSecondsLeft(walletTimeoutSeconds);
    setWalletStatus("connecting");
    setWalletDialogOpen(true);
    walletAbortRef.current = { aborted: false };

    try {
      let venda = vendaActual;
      if (!venda) {
        const otp = verifiedOtpId ?? otpId;
        if (!otp) throw new Error("Confirme primeiro o código enviado ao produtor.");
        // A venda é criada no servidor (totais, saldo, stock e PATEC validados
        // lá) e o stock fica reservado até estar paga.
        venda = await vendasApi.criar({
          farmer_id: farmer.id,
          items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
          otp_id: otp,
        });
        loadProducts();
        setVendaActual(venda);
        setLastSaleCode(venda.codigo);
        setLastSaleId(venda.id);
      }

      const r = await vendasApi.pedirParcela(
        venda.id,
        novaChaveParcela(venda.id, venda.parcelas_pagas + 1),
      );
      setVendaActual(r.venda);
      setWalletValor(r.pagamento.valor);

      if (r.pagamento.estado === "falhado" || r.pagamento.estado === "expirado") {
        setWalletError(r.pagamento.mensagem || "Pedido recusado pela Unitel Money.");
        setWalletErrorDetail(
          r.pagamento.codigo_resultado
            ? `Unitel ${r.pagamento.codigo_resultado}${r.pagamento.detalhe ? ` — ${r.pagamento.detalhe}` : ""}`
            : null,
        );

        setWalletStatus("failed");
        return;
      }

      setWalletConversationId(r.pagamento.referencia);
      if (r.pagamento.estado === "pendente") {
        // Em fila para a Unitel: a contagem do PIN só começa quando o pedido for aceite.
        setWalletStatus("connecting");
        toast.info("Pedido de PIN em fila para a Unitel Money…");
      } else {
        setWalletStatus("awaiting_pin");
        toast.info(
          `PIN de ${r.pagamento.valor.toLocaleString("pt-AO")} Kz pedido para ${maskPhone(farmer.phone)}…`,
        );
      }
      pollWalletStatus(r.pagamento.referencia, venda.id);
    } catch (e) {
      const msg =
        e instanceof VendaError
          ? e.message
          : (e as Error)?.message || "Erro ao contactar a carteira Money.";
      setWalletError(msg);
      setWalletStatus("failed");
      toast.error(msg);
      if (
        e instanceof VendaError &&
        ["limite_diario", "limite_valor_diario", "pedido_em_curso"].includes(e.codigo ?? "") &&
        vendaActual
      ) {
        setWalletDialogOpen(false);
        setPlanoOpen(true);
      }
    }
  };

  /** Desistência antes de qualquer parcela paga: cancela a venda (nada foi entregue). */
  const abandonWalletSale = async () => {
    const v = vendaActual;
    if (v && v.estado === "pendente" && v.pago === 0) {
      try {
        await vendasApi.cancelar(v.id, "Desistência no POS antes do 1.º pagamento");
        setVendaActual(null);
        loadProducts();
      } catch (e) {
        console.warn("Falha ao cancelar venda sem pagamentos:", e);
      }
    }
  };

  /** Acompanha o pedido de PIN até pago/falhado e actualiza o plano. */
  const pollWalletStatus = async (referencia: string, vendaId: string) => {
    const interval = 5000;
    const tick = async () => {
      if (walletAbortRef.current.aborted) return;
      try {
        const r = await vendasApi.estadoPagamento(vendaId, referencia);
        if (walletAbortRef.current.aborted) return;
        setVendaActual(r.venda);

        // A fila enviou o pedido e a Unitel aceitou: começa a contagem do PIN.
        if (r.pagamento.estado === "em_curso") {
          if (walletStatusRef.current === "connecting") {
            walletStatusRef.current = "awaiting_pin";
            setWalletSecondsLeft(walletTimeoutSeconds);
            setWalletStatus("awaiting_pin");
            toast.info(`PIN de ${r.pagamento.valor.toLocaleString("pt-AO")} Kz enviado ao telemóvel do produtor.`);
          }
        }

        if (r.pagamento.estado === "pago") {
          walletAbortRef.current.aborted = true;
          setWalletStatus("paid");
          setTimeout(() => setWalletDialogOpen(false), 800);
          setCart([]);
          if (r.venda.estado === "pago") {
            toast.success(`Pagamento concluído. Factura ${r.venda.factura.numero ?? ""} concluída.`);
            setPlanoOpen(false);
            await mostrarFacturaDaVenda(r.venda);
          } else {
            toast.success(
              `Parcela ${r.pagamento.numero_parcela} paga. Em dívida: ${r.venda.em_divida.toLocaleString("pt-AO")} Kz.`,
            );
            if (!r.venda.plano.aceita_pagamentos && r.venda.documentos?.some((d) => d.tipo === "FT")) {
              toast.info("Limite de hoje atingido: factura (FT) e recibo de hoje emitidos. A venda continua noutro dia.");
            }
            setPlanoOpen(true);
          }
          return;
        }
        if (r.pagamento.estado === "falhado" || r.pagamento.estado === "expirado") {
          walletAbortRef.current.aborted = true;
          setWalletStatus("failed");
          setWalletError(r.pagamento.mensagem || "Pagamento recusado pelo agricultor.");
          setWalletErrorDetail(
            r.pagamento.codigo_resultado
              ? `Unitel ${r.pagamento.codigo_resultado}${r.pagamento.detalhe ? ` — ${r.pagamento.detalhe}` : ""}`
              : null,
          );

          toast.error("Pagamento não concluído: " + (r.pagamento.mensagem || "PIN inválido ou negado."));
          return;
        }
      } catch (e) {
        console.warn("Wallet poll error:", e);
      }
      if (!walletAbortRef.current.aborted) {
        setTimeout(tick, interval);
      }
    };
    setTimeout(tick, interval);
  };

  /** Fecha o diálogo do PIN. O pedido expira no servidor; a venda mantém-se. */
  const cancelWalletPayment = () => {
    walletAbortRef.current.aborted = true;
    setWalletDialogOpen(false);
    setWalletStatus("idle");
    setPaymentStatus("idle");
    if (vendaActual) setPlanoOpen(true);
    toast.info("Pedido de PIN fechado. Pode voltar a pedir quando o produtor estiver pronto.");
  };

  /** Reenvia o pedido de PIN (nova tentativa da mesma parcela). */
  const resendWalletPayment = async () => {
    walletAbortRef.current.aborted = true;
    await initiateWalletPayment();
  };

  /** Plano de pagamento: pedir a próxima parcela de uma venda em aberto. */
  const pagarProximaParcela = async () => {
    setPlanoBusy(true);
    try {
      setPlanoOpen(false);
      await initiateWalletPayment();
    } finally {
      setPlanoBusy(false);
    }
  };

  /** Pedido de PIN em curso no plano: o servidor consulta a Unitel (ou expira o pedido). */
  const [planoVerificando, setPlanoVerificando] = useState(false);
  const verificarPedidoEmCurso = useCallback(
    async (silencioso = false) => {
      const v = vendaActual;
      const pedido = v?.plano.pedido_em_curso;
      if (!v || !pedido) return;
      if (!silencioso) setPlanoVerificando(true);
      try {
        const r = await vendasApi.estadoPagamento(v.id, pedido.referencia);
        setVendaActual(r.venda);
        if (r.pagamento.estado === "pago") {
          toast.success(`Parcela ${r.pagamento.numero_parcela} paga.`);
          if (r.venda.estado === "pago") {
            setPlanoOpen(false);
            await mostrarFacturaDaVenda(r.venda);
          }
        } else if (r.pagamento.estado === "falhado" || r.pagamento.estado === "expirado") {
          toast.error(
            `Pedido de PIN não concluído: ${r.pagamento.mensagem || "sem resposta da Unitel Money"}. Pode pedir de novo ou cancelar a venda.`,
          );
        } else if (!silencioso) {
          toast.info("A Unitel ainda não respondeu a este pedido.");
        }
      } catch (e) {
        if (!silencioso) toast.error(getErrorMessage(e));
      } finally {
        if (!silencioso) setPlanoVerificando(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vendaActual],
  );

  // Com o plano aberto e um pedido por resolver, consulta a cada 5 s (o diálogo do PIN pode já ter fechado).
  const pedidoEmCursoRef = vendaActual?.plano.pedido_em_curso?.referencia ?? null;
  useEffect(() => {
    if (!planoOpen || !pedidoEmCursoRef || walletDialogOpen) return;
    const t = setInterval(() => verificarPedidoEmCurso(true), 5000);
    return () => clearInterval(t);
  }, [planoOpen, pedidoEmCursoRef, walletDialogOpen, verificarPedidoEmCurso]);

  const cancelarVendaAberta = async () => {
    setPlanoBusy(true);
    try {
      await abandonWalletSale();
      setPlanoOpen(false);
      toast.info("Venda cancelada. Nada foi entregue nem cobrado.");
    } finally {
      setPlanoBusy(false);
    }
  };

  /** Abre um documento da venda (FT, recibo ou FR) para ver e imprimir. */
  const verDocumentoDaVenda = async (doc: DocumentoVendaDto) => {
    const v = vendaActual;
    if (!v) return;
    try {
      const f = await vendasApi.factura(v.id, doc.id);
      setInvoiceData({ ...invoiceDataFromFactura(f), patec_valid_until: patecValidity?.endDate ?? null });
      setInvoiceQR(f.qr_payload ?? "");
      setShowInvoice(true);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  /** Limpa o POS para atender outro produtor. Não cancela nada no servidor. */
  const prepararNovaVenda = () => {
    setReceiptOpen(false);
    setPlanoOpen(false);
    setVendaActual(null);
    setCart([]);
    setFarmer(null);
    setPatecBlock(null);
    setPatecValidity(null);
    setFarmerSearch("");
    setPaymentStatus("idle");
    setInvoiceData(null);
    setPatecItems([]);
  };

  /**
   * Fecha sem cancelar: o servidor emite a FT e o recibo do que foi pago, e o
   * recibo abre para imprimir (o produtor leva-o). A venda continua noutro dia.
   */
  const continuarVendaNoutroDia = async () => {
    const v = vendaActual;
    if (!v) return;
    setPlanoBusy(true);
    try {
      const { venda, recibo } = await vendasApi.continuarDepois(v.id);
      const validade = patecValidity?.endDate ?? null;
      prepararNovaVenda();
      if (recibo) {
        setInvoiceData({ ...invoiceDataFromFactura(recibo), patec_valid_until: validade });
        setInvoiceQR(recibo.qr_payload ?? "");
        setShowInvoice(true);
      }
      toast.success(
        `Venda ${venda.codigo} fica em aberto (em dívida: ${venda.em_divida.toLocaleString("pt-AO")} Kz). Entregue o recibo ao produtor.`,
      );
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setPlanoBusy(false);
    }
  };

  // Get unique categories for kiosk filter
  const productCategories = [
    "Todos",
    ...Array.from(new Set(products.map((p) => p.category))),
  ];

  const getKioskProducts = () => {
    let filtered = farmer ? getAvailableProducts() : products;
    if (kioskCategory !== "Todos")
      filtered = filtered.filter((p) => p.category === kioskCategory);
    if (productSearch)
      filtered = filtered.filter((p) =>
        p.name.toLowerCase().includes(productSearch.toLowerCase()),
      );
    return filtered;
  };

  // ─── KIOSK MODE ───
  if (kioskMode) {
    return (
      <div
        ref={posContainerRef}
        className="fixed inset-0 flex bg-[hsl(220,20%,10%)] text-[hsl(0,0%,90%)]"
        style={{ zIndex: 40, minHeight: "100dvh" }}
      >
        {/* LEFT — Products */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top bar */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-[hsl(220,15%,18%)]">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-[hsl(45,90%,50%)] flex items-center justify-center">
                <CreditCard className="h-4 w-4 text-[hsl(220,20%,10%)]" />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-heading font-bold text-sm">
                  MOSAP3 POS
                </span>
                {shiftContext?.seller_name && (
                  <span className="text-[9px] text-[hsl(220,10%,55%)]">
                    <span className="text-[hsl(45,90%,55%)]">
                      {shiftContext.seller_name}
                    </span>
                    {(() => {
                      const companyName = suppliers.find(
                        (s) => s.id === selectedSupplierId,
                      )?.name;
                      const terminalName =
                        shiftContext.pos_label || shiftContext.pos_code;
                      const parts = [companyName, terminalName].filter(Boolean);
                      return parts.length > 0 ? (
                        <> · {parts.join(", ")}</>
                      ) : null;
                    })()}
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 max-w-sm">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[hsl(220,10%,40%)]" />
                <input
                  ref={productSearchRef}
                  type="text"
                  placeholder="Pesquisar produtos..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[hsl(220,15%,15%)] border border-[hsl(220,15%,20%)] text-sm text-[hsl(0,0%,85%)] placeholder:text-[hsl(220,10%,40%)] focus:outline-none focus:border-[hsl(45,90%,50%)]"
                />
              </div>
            </div>
            {/* Category tabs */}
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
              {productCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setKioskCategory(cat)}
                  className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    kioskCategory === cat
                      ? "bg-[hsl(45,90%,50%)] text-[hsl(220,20%,10%)]"
                      : "bg-[hsl(220,15%,18%)] text-[hsl(220,10%,55%)] hover:bg-[hsl(220,15%,22%)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 ml-auto">
              {selectedSupplierId && !forcedSupplierId && (
                <button
                  onClick={() => {
                    if (
                      cart.length > 0 &&
                      !confirm(
                        "Trocar fornecedor irá limpar o carrinho actual. Continuar?",
                      )
                    )
                      return;
                    setCart([]);
                    setSelectedSupplierId("");
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[hsl(220,15%,15%)] hover:bg-[hsl(220,15%,20%)] transition-colors text-xs text-[hsl(0,0%,85%)]"
                  title="Trocar fornecedor"
                >
                  <Package className="h-3.5 w-3.5 text-[hsl(45,90%,55%)]" />
                  <span className="max-w-[140px] truncate">
                    {suppliers.find((s) => s.id === selectedSupplierId)?.name ||
                      "Trocar"}
                  </span>
                  <span className="text-[hsl(220,10%,55%)]">·</span>
                  <span className="text-[hsl(45,90%,55%)]">Trocar</span>
                </button>
              )}
              {shiftContext && onExitShift ? (
                <button
                  onClick={onExitShift}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[hsl(0,60%,20%)] hover:bg-[hsl(0,60%,25%)] transition-colors text-xs text-[hsl(0,70%,85%)]"
                  title="Fechar turno e sair"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sair
                </button>
              ) : (
                <button
                  onClick={() => toggleFullscreen(false)}
                  className="p-2 rounded-lg bg-[hsl(220,15%,15%)] hover:bg-[hsl(220,15%,20%)] transition-colors"
                  title="Sair Kiosk (F5)"
                >
                  <Minimize className="h-4 w-4" />
                </button>
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    className="p-2 rounded-lg bg-[hsl(220,15%,15%)] hover:bg-[hsl(220,15%,20%)] transition-colors"
                    title="Atalhos do teclado"
                  >
                    <Keyboard className="h-4 w-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-64 bg-[hsl(220,18%,14%)] border-[hsl(220,15%,22%)] text-[hsl(0,0%,88%)] p-3"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[hsl(220,10%,55%)] mb-2">
                    Atalhos
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {[
                      ["F1", "Pesquisar produtor"],
                      ["F2", "Pesquisar produto"],
                      ["F3", "Emitir venda"],
                      ["F4", "Limpar carrinho"],
                      ["F5", "Sair do Kiosk"],
                      ["Enter", "Confirmar venda"],
                      ["Esc", "Fechar/sair"],
                    ].map(([k, l]) => (
                      <li
                        key={k}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="text-[hsl(0,0%,82%)]">{l}</span>
                        <kbd className="px-1.5 py-0.5 rounded bg-[hsl(220,15%,18%)] border border-[hsl(220,15%,28%)] font-mono text-[10px] text-[hsl(45,90%,60%)]">
                          {k}
                        </kbd>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Supplier selector (if none selected) */}
          {!selectedSupplierId && (
            <div className="flex-1 flex items-center justify-center p-8 overflow-y-auto">
              <div className="w-full max-w-2xl space-y-5">
                <div className="text-center space-y-2">
                  <Monitor className="h-12 w-12 mx-auto text-[hsl(220,10%,30%)]" />
                  <p className="text-[hsl(220,10%,55%)] text-sm">
                    Seleccione um fornecedor para começar
                  </p>
                </div>
                {suppliers.length === 0 ? (
                  <p className="text-center text-xs text-[hsl(220,10%,40%)]">
                    Nenhum fornecedor disponível.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[60vh] overflow-y-auto pr-1">
                    {suppliers.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSupplierId(s.id)}
                        className="flex items-center gap-3 px-4 py-3 rounded-lg border border-[hsl(220,15%,22%)] bg-[hsl(220,15%,14%)] hover:border-[hsl(45,90%,50%)] hover:bg-[hsl(220,15%,18%)] transition-colors text-left"
                      >
                        <div className="h-8 w-8 rounded-md bg-[hsl(220,15%,20%)] flex items-center justify-center">
                          <Package className="h-4 w-4 text-[hsl(45,90%,55%)]" />
                        </div>
                        <span className="text-sm font-medium text-[hsl(0,0%,88%)] truncate">
                          {s.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Product grid */}
          {selectedSupplierId && (
            <div className="flex-1 overflow-y-auto p-4">
              {farmer?.patec && (
                <div className="mb-3 flex items-center gap-2 text-[10px] text-[hsl(220,10%,55%)]">
                  <Package className="h-3 w-3" />
                  <span>
                    Filtrado por{" "}
                    <strong className="text-[hsl(45,90%,55%)]">
                      {patecLabel(farmer.patec)}
                    </strong>
                  </span>
                </div>
              )}
              {farmer && !farmer.patec && (
                <div className="mb-3 flex items-center gap-2 p-2 rounded-lg bg-[hsl(0,60%,12%)] border border-[hsl(0,70%,40%)] text-[hsl(0,70%,70%)] text-xs">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>
                    Produtor sem PATEC atribuído — compras não permitidas.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                {getKioskProducts().map((p) => {
                  const remaining = farmer ? getRemainingLimit(p) : Infinity;
                  const inCart = cart.find((c) => c.product.id === p.id);
                  const noStock = p.stock === 0;
                  return (
                    <button
                      key={p.id}
                      disabled={farmer ? remaining <= 0 || noStock : false}
                      onClick={() =>
                        farmer
                          ? remaining > 0 && !noStock && addToCart(p)
                          : toast.info("Identifique o cliente primeiro")
                      }
                      className={`relative flex flex-col items-start p-3 rounded-xl border transition-all text-left ${
                        inCart
                          ? "border-[hsl(45,90%,50%)] bg-[hsl(220,15%,15%)]"
                          : "border-[hsl(220,15%,20%)] bg-[hsl(220,15%,13%)] hover:border-[hsl(220,15%,30%)] hover:bg-[hsl(220,15%,16%)]"
                      } ${(remaining <= 0 || noStock) && farmer ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      <div className="h-16 w-full flex items-center justify-center mb-2 rounded-lg bg-[hsl(220,15%,18%)]">
                        <ShoppingCart className="h-8 w-8 text-[hsl(220,10%,35%)]" />
                      </div>
                      <p className="text-xs font-medium leading-tight line-clamp-2">
                        {p.name}
                      </p>
                      <p className="text-sm font-bold text-[hsl(45,90%,55%)] mt-1 font-mono">
                        {Number(p.price).toLocaleString("pt-AO")} Kz
                        <span className="text-[9px] text-[hsl(220,10%,55%)] font-normal">
                          /{p.unit || "un"}
                        </span>
                      </p>
                      <p
                        className={`text-[9px] mt-0.5 font-medium ${noStock ? "text-[hsl(0,70%,65%)]" : p.stock <= 5 ? "text-[hsl(45,90%,55%)]" : "text-[hsl(220,10%,55%)]"}`}
                      >
                        Stock: {p.stock} {p.unit || "un"}
                      </p>
                      {farmer && p.max_per_farmer_per_season && (
                        <span
                          className={`mt-0.5 text-[9px] font-medium ${remaining <= 0 ? "text-[hsl(0,70%,65%)]" : "text-[hsl(45,90%,55%)]"}`}
                        >
                          Resta: {Math.max(0, remaining)}
                        </span>
                      )}
                      {noStock && (
                        <span className="absolute top-2 left-2 text-[8px] font-bold px-1.5 py-0.5 rounded bg-[hsl(0,60%,25%)] text-[hsl(0,70%,75%)]">
                          Sem stock
                        </span>
                      )}
                      {inCart && (
                        <div className="absolute top-2 right-2 h-5 w-5 rounded-full bg-[hsl(45,90%,50%)] text-[hsl(220,20%,10%)] flex items-center justify-center text-[10px] font-bold">
                          {inCart.quantity}
                        </div>
                      )}
                    </button>
                  );
                })}
                {getKioskProducts().length === 0 && (
                  <div className="col-span-full flex flex-col items-center justify-center py-16 text-[hsl(220,10%,35%)]">
                    <Package className="h-10 w-10 mb-2" />
                    <p className="text-sm">Nenhum produto encontrado</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT — Cart */}
        <div className="w-80 lg:w-96 flex flex-col border-l border-[hsl(220,15%,18%)] bg-[hsl(220,18%,12%)]">
          {/* Cart header */}
          <div className="px-4 py-3 border-b border-[hsl(220,15%,18%)]">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-[hsl(45,90%,50%)]" />
              <span className="font-heading font-bold text-sm">Carrinho</span>
              {cart.length > 0 && (
                <span className="ml-auto text-xs text-[hsl(220,10%,50%)]">
                  {cart.length} item(s)
                </span>
              )}
            </div>
          </div>

          {/* Client button */}
          <div className="px-4 py-2 border-b border-[hsl(220,15%,18%)]">
            {farmer ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 p-2 rounded-lg bg-[hsl(220,15%,15%)]">
                  <div className="h-8 w-8 rounded-full bg-[hsl(45,90%,50%)]/20 flex items-center justify-center">
                    <User className="h-4 w-4 text-[hsl(45,90%,55%)]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-medium truncate">
                        {farmer.full_name}
                      </p>
                      {farmer.patec ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[hsl(45,90%,50%)]/20 text-[hsl(45,90%,60%)] shrink-0">
                          {patecLabel(farmer.patec)}
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[hsl(0,70%,40%)]/20 text-[hsl(0,70%,65%)] shrink-0">
                          Sem PATEC
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[hsl(220,10%,45%)]">
                      {farmer.code} • {farmer.phone || "—"}
                    </p>
                    {farmer.patec && (farmer.patec_code || patecValidity) && (
                      <p className="text-[9px] text-[hsl(45,90%,55%)] font-medium leading-tight">
                        {farmer.patec_code && (
                          <>
                            Código:{" "}
                            <span className="font-mono">
                              {farmer.patec_code}
                            </span>
                          </>
                        )}
                        {patecValidity && (
                          <>
                            {" "}
                            · Válido até{" "}
                            <span className="font-mono">
                              {fmtDate(patecValidity.endDate)}
                            </span>
                          </>
                        )}
                      </p>
                    )}
                    {farmerBalance <= 0 && (
                      <p className="text-[9px] text-[hsl(0,70%,65%)] font-medium leading-none mt-0.5">
                        ⚠ Saldo insuficiente
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setFarmer(null);
                      setPatecBlock(null);
                      setPatecValidity(null);
                      setFarmerSearch("");
                      setCart([]);
                      setPatecItems([]);
                    }}
                    className="text-[hsl(220,10%,40%)] hover:text-[hsl(0,70%,60%)]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                {/* SIM status alert */}
                {(isSimBlocked(farmer.sim_status) ||
                  farmer.sim_status === "Pré desactivado") &&
                  (() => {
                    const r = simStatusReason(farmer.sim_status);
                    if (!r) return null;
                    const blocked = isSimBlocked(farmer.sim_status);
                    return (
                      <div
                        className={`rounded-lg p-2 text-[10px] space-y-1 border ${
                          blocked
                            ? "bg-[hsl(0,60%,12%)] border-[hsl(0,70%,40%)] text-[hsl(0,0%,90%)]"
                            : "bg-[hsl(45,60%,12%)] border-[hsl(45,80%,40%)] text-[hsl(45,30%,90%)]"
                        }`}
                      >
                        <div className="flex items-start gap-1.5">
                          {blocked ? (
                            <Ban className="h-3 w-3 mt-0.5 shrink-0 text-[hsl(0,70%,65%)]" />
                          ) : (
                            <ShieldAlert className="h-3 w-3 mt-0.5 shrink-0 text-[hsl(45,90%,60%)]" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p
                              className={`font-bold ${blocked ? "text-[hsl(0,70%,70%)]" : "text-[hsl(45,90%,65%)]"}`}
                            >
                              {blocked ? "⛔ Venda recusada" : "⚠ Atenção"} —{" "}
                              {r.title}
                            </p>
                            <p className="leading-snug">
                              <strong>SIM:</strong> {farmer.sim_status}
                            </p>
                            <p className="leading-snug">{r.reason}</p>
                            <p className="leading-snug">
                              <strong>Recomendação:</strong> {r.recomendacao}
                            </p>
                            {blocked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setManagerRoleFilter("__all__");
                                  loadManagers();
                                  setContactConfirmOpen(true);
                                }}
                                disabled={contactingManager}
                                className="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded bg-[hsl(220,15%,18%)] border border-[hsl(220,15%,28%)] text-[hsl(0,0%,85%)] hover:bg-[hsl(220,15%,22%)] disabled:opacity-50"
                              >
                                <Send className="h-2.5 w-2.5" />
                                {contactingManager
                                  ? "A enviar…"
                                  : "Contactar gestor"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                {/* PATEC checklist */}
                {patecItems.length > 0 && (
                  <div className="rounded-lg border border-[hsl(220,15%,22%)] bg-[hsl(220,15%,13%)] p-2">
                    <p className="text-[10px] font-semibold text-[hsl(220,10%,60%)] uppercase mb-1.5 flex items-center gap-1">
                      <Package className="h-3 w-3" /> Itens do{" "}
                      {farmer.patec ? patecLabel(farmer.patec) : "PATEC"}
                    </p>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {["Insumos", "Pecuária", "Serviços"].map((cat) => {
                        const items = patecItems.filter(
                          (i) => i.category === cat,
                        );
                        if (items.length === 0) return null;
                        return (
                          <div key={cat}>
                            <p className="text-[9px] font-bold text-[hsl(220,10%,45%)] uppercase tracking-wide">
                              {cat}
                            </p>
                            {items.map((item) => {
                              const hasProduct = products.some(
                                (p) =>
                                  p.patec_number === farmer.patec &&
                                  p.name.toLowerCase() ===
                                    item.name.toLowerCase() &&
                                  p.stock > 0,
                              );
                              const hasProductNoStock =
                                !hasProduct &&
                                products.some(
                                  (p) =>
                                    p.patec_number === farmer.patec &&
                                    p.name.toLowerCase() ===
                                      item.name.toLowerCase(),
                                );
                              return (
                                <div
                                  key={item.id}
                                  className="flex items-center gap-1 text-[10px]"
                                >
                                  {hasProduct ? (
                                    <Check className="h-2.5 w-2.5 text-[hsl(120,60%,55%)] shrink-0" />
                                  ) : hasProductNoStock ? (
                                    <AlertTriangle className="h-2.5 w-2.5 text-[hsl(45,90%,55%)] shrink-0" />
                                  ) : (
                                    <AlertTriangle className="h-2.5 w-2.5 text-[hsl(220,10%,30%)] shrink-0" />
                                  )}
                                  <span
                                    className={`truncate ${!hasProduct && !hasProductNoStock ? "text-[hsl(220,10%,40%)]" : "text-[hsl(0,0%,80%)]"}`}
                                  >
                                    {item.name}
                                  </span>
                                  {hasProductNoStock && (
                                    <span className="text-[8px] text-[hsl(45,90%,55%)] ml-auto">
                                      Sem stock
                                    </span>
                                  )}
                                  {!hasProduct && !hasProductNoStock && (
                                    <span className="text-[8px] text-[hsl(220,10%,35%)] ml-auto">
                                      Indisp.
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative">
                <div className="flex gap-2">
                  <input
                    ref={farmerSearchRef}
                    type="text"
                    placeholder="Nome / código / telefone / BI..."
                    value={farmerSearch}
                    onChange={(e) => setFarmerSearch(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchFarmer()}
                    onBlur={() =>
                      setTimeout(() => setShowSuggestions(false), 200)
                    }
                    onFocus={() =>
                      farmerSuggestions.length > 0 && setShowSuggestions(true)
                    }
                    className="flex-1 px-3 py-2 rounded-lg bg-[hsl(220,15%,15%)] border border-[hsl(220,15%,22%)] text-xs text-[hsl(0,0%,85%)] placeholder:text-[hsl(220,10%,35%)] focus:outline-none focus:border-[hsl(45,90%,50%)]"
                  />
                  <button
                    onClick={searchFarmer}
                    className="px-3 rounded-lg bg-[hsl(220,15%,18%)] border border-[hsl(220,15%,22%)] hover:bg-[hsl(220,15%,22%)] transition-colors"
                  >
                    <Users className="h-4 w-4" />
                  </button>
                </div>
                {showSuggestions && farmerSuggestions.length > 0 && (
                  <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-[hsl(220,15%,12%)] border border-[hsl(220,15%,22%)] rounded-lg shadow-lg max-h-72 overflow-y-auto">
                    {farmerSuggestions.map((s) => (
                      <button
                        key={s.code}
                        onClick={() => selectFarmerFromSuggestion(s)}
                        className="w-full text-left px-3 py-2 hover:bg-[hsl(220,15%,18%)] flex items-center gap-2 text-xs border-b border-[hsl(220,15%,18%)] last:border-0"
                      >
                        <User className="h-3 w-3 text-[hsl(220,10%,45%)] flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate text-[hsl(0,0%,85%)]">
                            {s.full_name}
                          </p>
                          <p className="text-[10px] text-[hsl(220,10%,45%)]">
                            {s.code} • {s.phone || "—"}
                          </p>
                        </div>
                        {s.patec ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[hsl(45,90%,50%)]/20 text-[hsl(45,90%,60%)] shrink-0">
                            {patecLabel(s.patec)}
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[hsl(0,70%,40%)]/20 text-[hsl(0,70%,65%)] shrink-0">
                            Sem PATEC
                          </span>
                        )}
                      </button>
                    ))}
                    {farmerTotalCount !== null && (
                      <div className="sticky bottom-0 bg-[hsl(220,15%,10%)] border-t border-[hsl(220,15%,22%)]">
                        <div className="px-3 py-1.5 text-[10px] text-[hsl(220,10%,60%)] text-center">
                          {farmerSuggestions.length} de{" "}
                          <strong className="text-[hsl(0,0%,80%)]">
                            {farmerTotalCount}
                          </strong>{" "}
                          resultado{farmerTotalCount === 1 ? "" : "s"}
                          {farmerHasMore &&
                            farmerTotalCount > FARMER_PAGE_SIZE && (
                              <span className="text-[hsl(45,90%,55%)]">
                                {" "}
                                · refine para precisão
                              </span>
                            )}
                        </div>
                        {farmerHasMore && (
                          <button
                            onMouseDown={(e) => {
                              e.preventDefault();
                              loadMoreFarmerSuggestions();
                            }}
                            disabled={farmerLoadingMore}
                            className="w-full px-3 py-2 text-[10px] text-[hsl(45,90%,55%)] text-center border-t border-[hsl(220,15%,22%)] hover:bg-[hsl(220,15%,14%)] disabled:opacity-50"
                          >
                            {farmerLoadingMore
                              ? "A carregar…"
                              : `Carregar mais ${Math.min(FARMER_PAGE_SIZE, farmerTotalCount - farmerSuggestions.length)}`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cart items */}
          <div className="flex-1 overflow-y-auto px-4 py-2">
            {patecBlock && (
              <div className="mb-3 rounded-lg border border-[hsl(0,70%,40%)] bg-[hsl(0,60%,12%)] p-3 text-[hsl(0,0%,90%)] sticky top-0 z-10">
                <div className="flex items-start gap-2">
                  <Ban className="h-4 w-4 mt-0.5 text-[hsl(0,70%,65%)] shrink-0" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-[hsl(0,70%,70%)]">
                      ⛔ Venda bloqueada — {patecBlock.title}
                    </p>
                    <p>{patecBlock.message}</p>
                    <p>
                      <strong>O que fazer:</strong> {patecBlock.hint}
                    </p>
                    {patecBlock.nextSeason && (
                      <p>
                        <strong>Próxima época:</strong>{" "}
                        {patecBlock.nextSeason.name} (a partir de{" "}
                        {fmtDate(patecBlock.nextSeason.start_date)}).
                      </p>
                    )}
                    {patecBlock.lastSeason && (
                      <p>
                        <strong>Última época:</strong>{" "}
                        {patecBlock.lastSeason.name} (terminou a{" "}
                        {fmtDate(patecBlock.lastSeason.end_date)}).
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-[hsl(220,10%,30%)]">
                <ShoppingCart className="h-12 w-12 mb-3" />
                <p className="font-medium text-sm">Carrinho vazio</p>
                <p className="text-xs text-[hsl(220,10%,25%)]">
                  Toque nos produtos
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {cart.map((c) => (
                  <div
                    key={c.product.id}
                    className="flex items-center gap-2 p-2 rounded-lg bg-[hsl(220,15%,15%)]"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">
                        {c.product.name}
                      </p>
                      <p className="text-[10px] text-[hsl(220,10%,45%)]">
                        {Number(c.product.price).toLocaleString("pt-AO")} Kz ×{" "}
                        {c.quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQuantity(c.product.id, -1)}
                        className="h-6 w-6 rounded bg-[hsl(220,15%,20%)] flex items-center justify-center hover:bg-[hsl(220,15%,25%)]"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <CartQtyInput
                        value={c.quantity}
                        unit={c.product.unit}
                        onCommit={(q) => setQuantity(c.product.id, q)}
                        className="border-[hsl(220,15%,25%)] bg-[hsl(220,15%,10%)] text-white"
                      />
                      <button
                        onClick={() => updateQuantity(c.product.id, 1)}
                        className="h-6 w-6 rounded bg-[hsl(220,15%,20%)] flex items-center justify-center hover:bg-[hsl(220,15%,25%)]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => removeFromCart(c.product.id)}
                        className="h-6 w-6 rounded flex items-center justify-center text-[hsl(0,60%,55%)] hover:bg-[hsl(0,50%,20%)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom: totals + payment */}
          <div className="border-t border-[hsl(220,15%,18%)] px-4 py-3 space-y-2">
            <div className="flex justify-between text-xs text-[hsl(220,10%,55%)]">
              <span>Subtotal</span>
              <span className="font-mono">
                {cartSubtotal.toLocaleString("pt-AO")} Kz
              </span>
            </div>
            <div className="flex justify-between text-xs text-[hsl(220,10%,45%)]">
              <span>IVA (14%)</span>
              <span className="font-mono">
                {cartIva.toLocaleString("pt-AO")} Kz
              </span>
            </div>
            <div className="flex justify-between items-center font-bold">
              <span>Total</span>
              <span className="text-lg font-mono text-[hsl(45,90%,55%)]">
                {cartTotal.toLocaleString("pt-AO")} Kz
              </span>
            </div>
            {farmer && (
              <SaldoResumo
                saldo={farmerBalance}
                limites={limitesHoje}
                total={cartTotal}
                className="text-[hsl(220,10%,55%)]"
              />
            )}
            {/* Doc type */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setKioskDocType("factura")}
                className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                  kioskDocType === "factura"
                    ? "bg-[hsl(220,15%,25%)] text-[hsl(0,0%,90%)] border border-[hsl(220,10%,40%)]"
                    : "bg-[hsl(220,15%,15%)] text-[hsl(220,10%,45%)] border border-[hsl(220,15%,20%)]"
                }`}
              >
                Factura
              </button>
              <button
                onClick={() => setKioskDocType("frecibo")}
                className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                  kioskDocType === "frecibo"
                    ? "bg-[hsl(45,80%,45%)] text-[hsl(220,20%,10%)] border border-[hsl(45,80%,50%)]"
                    : "bg-[hsl(220,15%,15%)] text-[hsl(220,10%,45%)] border border-[hsl(220,15%,20%)]"
                }`}
              >
                F-Recibo
              </button>
            </div>

            {/* Método de pagamento: só Unitel Money — sem escolha manual
                (numerário/cartão/transferência removidos a pedido). */}
            <div className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-[10px] font-medium bg-[hsl(200,60%,35%)] text-[hsl(0,0%,95%)] border border-[hsl(200,60%,45%)]">
              <Smartphone className="h-4 w-4" />
              Mobile Money
            </div>

            {supplierHasSeries === false && (
              <Alert variant="destructive" className="py-2">
                <Ban className="h-4 w-4" />
                <AlertDescription className="text-xs">
                  Este fornecedor não tem série de facturação configurada — não
                  é possível facturar. Configure uma em Séries.
                </AlertDescription>
              </Alert>
            )}

            {/* Submit */}
            <button
              disabled={
                cart.length === 0 ||
                !farmer ||
                processing ||
                farmerBalance <= 0 ||
                cartTotal > farmerBalance ||
                isSimBlocked(farmer?.sim_status) ||
                !!patecBlock ||
                supplierHasSeries === false
              }
              onClick={() => setConfirmOpen(true)}
              className="w-full py-3 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
            >
              <CreditCard className="h-4 w-4" />
              Processar Pagamento
            </button>
          </div>
        </div>

        {/* Kiosk dialogs reuse normal dialogs */}
        {/* Modal de Confirmação de Venda (Kiosk Mode) */}
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent className="bg-[hsl(220,18%,14%)] border-[hsl(220,15%,22%)] text-[hsl(0,0%,88%)] max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle>
                Confirmar Venda ({kioskDocType === "factura" ? "FT" : "FR"})
              </DialogTitle>
            </DialogHeader>

            {/* Corpo com scroll flexível para nunca cortar o rodapé */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              <div className="p-3 bg-[hsl(220,15%,12%)] rounded-lg space-y-1">
                <p className="font-medium text-sm">{farmer?.full_name}</p>
                <p className="text-xs text-[hsl(220,10%,55%)]">
                  {farmer?.code} •{" "}
                  {farmer?.patec ? patecLabel(farmer.patec) : "Sem PATEC"} •
                  Tel: {farmer?.phone || "—"}
                </p>
                {farmer?.patec && (farmer.patec_code || patecValidity) && (
                  <p className="text-[10px] text-[hsl(45,90%,55%)] leading-tight">
                    {farmer.patec_code && (
                      <>
                        Código PATEC:{" "}
                        <span className="font-mono">{farmer.patec_code}</span>
                      </>
                    )}
                    {patecValidity && (
                      <>
                        {" "}
                        · Válido até{" "}
                        <span className="font-mono">
                          {fmtDate(patecValidity.endDate)}
                        </span>
                      </>
                    )}
                  </p>
                )}
                {!farmer?.phone && (
                  <p className="text-[11px] text-[hsl(0,70%,65%)] font-medium mt-1">
                    ⚠ Agricultor sem telefone — não é possível processar via
                    Unitel Money / OTP.
                  </p>
                )}
              </div>

              <div className="space-y-1">
                {cart.map((c) => (
                  <div
                    key={c.product.id}
                    className="flex justify-between text-xs sm:text-sm"
                  >
                    <span className="truncate max-w-[200px]">
                      {c.product.name} × {c.quantity}
                    </span>
                    <span className="font-mono">
                      {(c.product.price * c.quantity).toLocaleString("pt-AO")}{" "}
                      Kz
                    </span>
                  </div>
                ))}
              </div>

              <Separator className="bg-[hsl(220,15%,22%)]" />

              <div className="flex justify-between font-bold text-base sm:text-lg">
                <span>Total</span>
                <span className="text-[hsl(45,90%,55%)] font-mono">
                  {cartTotal.toLocaleString("pt-AO")} Kz
                </span>
              </div>

              {cartTotal > farmerBalance && (
                <p className="text-xs text-[hsl(0,70%,60%)] font-semibold text-center">
                  Saldo insuficiente
                </p>
              )}

              {patecBlock && (
                <Alert variant="destructive" className="mt-3">
                  <Ban className="h-4 w-4" />
                  <AlertTitle className="font-bold">
                    ⛔ Venda bloqueada — {patecBlock.title}
                  </AlertTitle>
                  <AlertDescription className="text-xs space-y-1 mt-1">
                    <p>{patecBlock.message}</p>
                    <p>
                      <strong>O que fazer:</strong> {patecBlock.hint}
                    </p>
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {/* Rodapé Fixo */}
            <DialogFooter className="mt-4 pt-2 border-t border-[hsl(220,15%,20%)] flex-row justify-end gap-2">
              <Button
                variant="outline"
                className="text-black"
                onClick={() => setConfirmOpen(false)}
              >
                Cancelar
              </Button>

              <Button
                onClick={sendOtp}
                disabled={
                  processing ||
                  otpSending ||
                  !!patecBlock ||
                  !farmer?.phone ||
                  farmerBalance <= 0
                }
                className="bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
              >
                {otpSending ? "A enviar OTP..." : "Enviar OTP e Pagar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
          <DialogContent className="bg-[hsl(220,18%,14%)] border-[hsl(220,15%,22%)] text-[hsl(0,0%,88%)]">
            <div className="text-center space-y-3">
              <div
                className={`h-16 w-16 rounded-full flex items-center justify-center mx-auto ${paymentStatus === "paid" ? "bg-[hsl(140,60%,20%)]" : paymentStatus === "failed" ? "bg-[hsl(0,60%,20%)]" : "bg-[hsl(220,15%,18%)]"}`}
              >
                {paymentStatus === "polling" ? (
                  <div className="h-8 w-8 border-4 border-[hsl(45,90%,50%)] border-t-transparent rounded-full animate-spin" />
                ) : paymentStatus === "paid" ? (
                  <Check className="h-8 w-8 text-[hsl(140,60%,60%)]" />
                ) : paymentStatus === "failed" ? (
                  <AlertTriangle className="h-8 w-8 text-[hsl(0,70%,60%)]" />
                ) : (
                  <Check className="h-8 w-8 text-[hsl(45,90%,55%)]" />
                )}
              </div>
              <h2 className="text-lg font-bold">
                {paymentStatus === "polling"
                  ? "Aguardando..."
                  : paymentStatus === "paid"
                    ? "Pago!"
                    : paymentStatus === "failed"
                      ? "Falhou"
                      : "Registada!"}
              </h2>
              <p className="text-sm text-[hsl(220,10%,50%)]">
                Código:{" "}
                <span className="font-mono font-bold text-[hsl(0,0%,85%)]">
                  {lastSaleCode}
                </span>
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="text-black"
                  onClick={() => setShowInvoice(true)}
                  disabled={!invoiceData}
                >
                  <Printer className="h-4 w-4 mr-1" /> Ver Factura
                </Button>
                <Button
                  onClick={() => {
                    setReceiptOpen(false);
                    setFarmer(null);
                    setPatecBlock(null);
                    setPatecValidity(null);
                    setFarmerSearch("");
                    setPaymentStatus("idle");
                    setInvoiceData(null);
                    setPatecItems([]);
                  }}
                  className="flex-1 bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
                >
                  Nova Venda
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showInvoice} onOpenChange={setShowInvoice}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{invoiceData?.document_type === "RC" ? "Recibo" : invoiceData?.document_type === "FT" ? "Factura" : "Factura / Recibo"}</DialogTitle>
            </DialogHeader>
            {invoiceData && (
              <InvoicePDF data={invoiceData} qrContent={invoiceQR} />
            )}
          </DialogContent>
        </Dialog>

        {/* Plano de pagamento parcelar */}
        <Dialog open={planoOpen && !!vendaActual} onOpenChange={setPlanoOpen}>
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Plano de pagamento</DialogTitle>
            </DialogHeader>
            {vendaActual && (
              <PlanoPagamento
                venda={vendaActual}
                onPagar={pagarProximaParcela}
                onCancelar={cancelarVendaAberta}
                onVerDocumento={verDocumentoDaVenda}
                onContinuarDepois={continuarVendaNoutroDia}
                onVerificar={() => verificarPedidoEmCurso(false)}
                aVerificar={planoVerificando}
                aProcessar={planoBusy}
              />
            )}
          </DialogContent>
        </Dialog>

        {/* Wallet Dialog (Unitel Money) — também disponível em modo Kiosk */}
        <Dialog
          open={walletDialogOpen}
          onOpenChange={(o) => {
            if (
              !o &&
              (walletStatus === "connecting" || walletStatus === "awaiting_pin")
            )
              return;
            setWalletDialogOpen(o);
          }}
        >
          <DialogContent className="max-w-md bg-[hsl(220,18%,14%)] border-[hsl(220,15%,22%)] text-[hsl(0,0%,88%)]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Smartphone className="h-5 w-5" />
                Confirmação na carteira Money
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="rounded-lg border border-[hsl(220,15%,22%)] bg-[hsl(220,15%,12%)] p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-[hsl(220,10%,55%)]">Agricultor</span>
                  <span className="font-medium">{farmer?.full_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[hsl(220,10%,55%)]">Telemóvel</span>
                  <span className="font-mono">{maskPhone(farmer?.phone)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[hsl(220,10%,55%)]">Parcela</span>
                  <span className="font-semibold">
                    {walletValor.toLocaleString("pt-AO")} Kz
                  </span>
                </div>
              </div>
              {walletStatus === "connecting" && (
                <Alert>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <AlertTitle>A conectar à carteira Money…</AlertTitle>
                </Alert>
              )}
              {walletStatus === "awaiting_pin" && (
                <Alert>
                  <Smartphone className="h-4 w-4" />
                  <AlertTitle>Aguardando PIN — {walletSecondsLeft}s</AlertTitle>
                  <AlertDescription>
                    Peça ao agricultor para introduzir o PIN da carteira Money.
                  </AlertDescription>
                </Alert>
              )}
              {walletStatus === "paid" && (
                <Alert>
                  <Check className="h-4 w-4" />
                  <AlertTitle>Pagamento confirmado</AlertTitle>
                  <AlertDescription>Parcela registada.</AlertDescription>
                </Alert>
              )}
              {walletStatus === "failed" && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Pagamento não concluído</AlertTitle>
                  <AlertDescription>
                    {walletError || "Erro na carteira Money."}
                    {walletErrorDetail && (
                      <span className="block mt-1 text-xs opacity-80">{walletErrorDetail}</span>
                    )}
                  </AlertDescription>
                </Alert>
              )}
              {walletStatus === "timeout" && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Tempo esgotado</AlertTitle>
                  <AlertDescription>
                    A aguardar a resposta final da Unitel Money: se o pagamento falhar ou for concluído, aparece aqui.
                  </AlertDescription>
                </Alert>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              {(walletStatus === "awaiting_pin" ||
                walletStatus === "connecting") && (
                <Button
                  variant="outline"
                  className="text-black"
                  onClick={cancelWalletPayment}
                >
                  Cancelar
                </Button>
              )}
              {(walletStatus === "failed" || walletStatus === "timeout") && (
                <>
                  <Button
                    variant="outline"
                    className="text-black"
                    onClick={() => {
                      setWalletDialogOpen(false);
                      setWalletStatus("idle");
                    }}
                  >
                    Fechar
                  </Button>
                  <Button onClick={resendWalletPayment}>Reenviar pedido</Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* OTP Dialog — também disponível em modo Kiosk */}
        <Dialog
          open={otpDialogOpen}
          onOpenChange={(o) => {
            if (otpStatus !== "sending" && otpStatus !== "verifying")
              setOtpDialogOpen(o);
          }}
        >
          <DialogContent
            onPointerDownOutside={(e) => {
              if (otpStatus === "sending" || otpStatus === "verifying")
                e.preventDefault();
            }}
            onEscapeKeyDown={(e) => {
              if (otpStatus === "sending" || otpStatus === "verifying")
                e.preventDefault();
            }}
          >
            <DialogHeader>
              <DialogTitle>Verificação do Agricultor</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 relative">
              {(otpStatus === "sending" || otpStatus === "verifying") && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-[1px] rounded-md">
                  <Loader2 className="h-8 w-8 text-primary animate-spin" />
                  <p className="text-sm font-medium text-foreground">
                    {otpStatus === "sending"
                      ? "A enviar SMS... por favor aguarde"
                      : "A validar pagamento... não feche"}
                  </p>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Código de 6 dígitos enviado por SMS para{" "}
                <strong className="text-foreground">
                  {otpMaskedPhone || farmer?.phone}
                </strong>
                .
              </p>
              {otpExpired && (
                <Alert variant="destructive">
                  <AlertTitle className="text-sm">
                    Código OTP expirado
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Gere um novo código para retomar o pagamento.
                  </AlertDescription>
                </Alert>
              )}
              <div>
                <input
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  disabled={
                    otpExpired ||
                    otpSecondsLeft === 0 ||
                    otpStatus === "sending" ||
                    otpStatus === "verifying"
                  }
                  onChange={(e) =>
                    setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  className="w-full text-center text-3xl tracking-[0.6em] font-mono py-3 rounded-md border bg-background disabled:opacity-50 disabled:cursor-not-allowed"
                  placeholder="••••••"
                />
                <div className="flex items-center justify-between mt-2 text-xs text-muted-foreground">
                  <span>
                    {otpExpired || otpSecondsLeft === 0 ? (
                      <strong className="text-destructive">Expirado</strong>
                    ) : (
                      <>
                        Expira em:{" "}
                        <strong
                          className={
                            otpSecondsLeft < 30
                              ? "text-destructive"
                              : "text-foreground"
                          }
                        >
                          {Math.floor(otpSecondsLeft / 60)}:
                          {String(otpSecondsLeft % 60).padStart(2, "0")}
                        </strong>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={sendOtp}
                    disabled={
                      otpSending ||
                      otpStatus === "verifying" ||
                      otpResendCooldown > 0
                    }
                    className="text-primary hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    {otpResendCooldown > 0
                      ? `Reenviar SMS (${otpResendCooldown}s)`
                      : otpSending
                        ? "A enviar..."
                        : "Reenviar SMS"}
                  </button>
                </div>
                {otpAttemptsLeft !== null && otpAttemptsLeft < 5 && (
                  <p className="mt-1 text-xs text-warning">
                    Tentativas restantes: <strong>{otpAttemptsLeft}</strong>
                  </p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setOtpDialogOpen(false)}
                disabled={otpStatus === "sending" || otpStatus === "verifying"}
              >
                Cancelar
              </Button>
              {otpExpired || otpSecondsLeft === 0 ? (
                <Button
                  onClick={sendOtp}
                  disabled={
                    otpSending ||
                    otpStatus === "verifying" ||
                    otpResendCooldown > 0
                  }
                  className="bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
                >
                  {otpSending
                    ? "A reenviar..."
                    : otpResendCooldown > 0
                      ? `Aguarde ${otpResendCooldown}s`
                      : "Gerar novo OTP"}
                </Button>
              ) : (
                <Button
                  onClick={verifyOtpAndPay}
                  disabled={
                    otpVerifying ||
                    otpProcessingLocked ||
                    otpStatus === "sending" ||
                    otpCode.length !== 6
                  }
                  className="bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
                >
                  {otpVerifying || otpProcessingLocked
                    ? "A validar..."
                    : "Validar e Pagar"}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ─── NORMAL MODE ───
  return (
    <div ref={posContainerRef} className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Monitor className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-heading font-bold">
            Terminal POS — MOSAP3Pay
          </h1>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            className="gap-1 text-xs"
            onClick={() => toggleFullscreen()}
            title="F5 — Modo Kiosk"
          >
            <Maximize className="h-4 w-4" /> Modo Kiosk (F5)
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 text-xs text-muted-foreground"
            title="Atalhos de teclado"
          >
            <Keyboard className="h-4 w-4" />
            <span className="hidden md:inline">F1-F5 • Enter • Esc</span>
          </Button>
        </div>
      </div>

      {/* Supplier selection */}
      <div className="flex gap-3 flex-wrap">
        <div className="w-64">
          <Label className="text-xs">Fornecedor</Label>
          <Select
            value={selectedSupplierId}
            onValueChange={setSelectedSupplierId}
          >
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar fornecedor..." />
            </SelectTrigger>
            <SelectContent>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!selectedSupplierId ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Seleccione um fornecedor para começar
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left: Farmer ID + Products */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <User className="h-4 w-4" /> Identificar Produtor
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="relative">
                  <div className="flex gap-2">
                    <Input
                      ref={farmerSearchRef}
                      placeholder="Nome, código, telefone ou BI do produtor..."
                      value={farmerSearch}
                      onChange={(e) => setFarmerSearch(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && searchFarmer()}
                      onBlur={() =>
                        setTimeout(() => setShowSuggestions(false), 200)
                      }
                      onFocus={() =>
                        farmerSuggestions.length > 0 && setShowSuggestions(true)
                      }
                      className="flex-1"
                    />
                    <Button onClick={searchFarmer}>
                      <Search className="h-4 w-4 mr-1" /> Pesquisar
                    </Button>
                  </div>
                  {showSuggestions && farmerSuggestions.length > 0 && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg max-h-80 overflow-y-auto">
                      {farmerSuggestions.map((s) => (
                        <button
                          key={s.code}
                          onClick={() => selectFarmerFromSuggestion(s)}
                          className="w-full text-left px-3 py-2 hover:bg-accent flex items-center gap-2 text-sm border-b border-border last:border-0"
                        >
                          <User className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate">
                              {s.full_name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {s.code} • {s.phone || "—"}
                            </p>
                          </div>
                          {s.patec ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {patecLabel(s.patec)}
                            </Badge>
                          ) : (
                            <Badge
                              variant="destructive"
                              className="text-[10px]"
                            >
                              Sem PATEC
                            </Badge>
                          )}
                        </button>
                      ))}
                      {farmerTotalCount !== null && (
                        <div className="sticky bottom-0 bg-muted/50 border-t border-border">
                          <div className="px-3 py-1.5 text-[11px] text-muted-foreground text-center">
                            {farmerSuggestions.length} de{" "}
                            <strong className="text-foreground">
                              {farmerTotalCount}
                            </strong>{" "}
                            resultado{farmerTotalCount === 1 ? "" : "s"}
                            {farmerHasMore &&
                              farmerTotalCount > FARMER_PAGE_SIZE && (
                                <span className="text-primary">
                                  {" "}
                                  · refine para precisão
                                </span>
                              )}
                          </div>
                          {farmerHasMore && (
                            <button
                              onMouseDown={(e) => {
                                e.preventDefault();
                                loadMoreFarmerSuggestions();
                              }}
                              disabled={farmerLoadingMore}
                              className="w-full px-3 py-2 text-[11px] text-primary text-center border-t border-border hover:bg-muted disabled:opacity-50"
                            >
                              {farmerLoadingMore
                                ? "A carregar…"
                                : `Carregar mais ${Math.min(FARMER_PAGE_SIZE, farmerTotalCount - farmerSuggestions.length)}`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {farmer && (
                  <div className="mt-3 p-3 rounded-lg bg-muted/50 flex items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <User className="h-6 w-6 text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold">{farmer.full_name}</p>
                      <p className="text-xs text-muted-foreground">
                        Código: {farmer.code} • Tel: {farmer.phone || "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      {farmer.patec ? (
                        <Badge className="text-xs">
                          {patecLabel(farmer.patec)}
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="text-xs">
                          Sem PATEC
                        </Badge>
                      )}
                      {farmer.patec && (farmer.patec_code || patecValidity) && (
                        <p className="text-[10px] text-muted-foreground mt-1 leading-tight">
                          {farmer.patec_code && (
                            <>
                              Código:{" "}
                              <span className="font-mono text-foreground">
                                {farmer.patec_code}
                              </span>
                            </>
                          )}
                          {patecValidity && (
                            <>
                              <br />
                              Válido até{" "}
                              <span className="font-mono text-foreground">
                                {fmtDate(patecValidity.endDate)}
                              </span>
                            </>
                          )}
                        </p>
                      )}
                      {farmerBalance <= 0 && (
                        <p className="text-[10px] text-destructive font-medium mt-1">
                          ⚠ Saldo insuficiente
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {farmer &&
                  (isSimBlocked(farmer.sim_status) ||
                    farmer.sim_status === "Pré desactivado") &&
                  (() => {
                    const r = simStatusReason(farmer.sim_status);
                    if (!r) return null;
                    const blocked = isSimBlocked(farmer.sim_status);
                    return (
                      <Alert
                        variant={blocked ? "destructive" : "default"}
                        className={`mt-3 ${blocked ? "" : "border-warning bg-warning/10 text-warning-foreground"}`}
                      >
                        {blocked ? (
                          <Ban className="h-4 w-4" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-warning" />
                        )}
                        <AlertTitle className="font-bold">
                          {blocked ? "⛔ Venda recusada — " : "⚠ Atenção — "}
                          {r.title}
                        </AlertTitle>
                        <AlertDescription className="text-xs space-y-1 mt-1">
                          <p>
                            <strong>Estado do SIM:</strong> {farmer.sim_status}
                          </p>
                          <p>
                            <strong>Motivo:</strong> {r.reason}
                          </p>
                          <p>
                            <strong>Recomendação:</strong> {r.recomendacao}
                          </p>
                          {blocked && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="mt-2 h-7 text-xs gap-1.5 bg-background hover:bg-background/80"
                              onClick={() => {
                                setManagerRoleFilter("__all__");
                                loadManagers();
                                setContactConfirmOpen(true);
                              }}
                              disabled={contactingManager}
                            >
                              <Send className="h-3 w-3" />
                              {contactingManager
                                ? "A enviar…"
                                : "Contactar gestor"}
                            </Button>
                          )}
                        </AlertDescription>
                      </Alert>
                    );
                  })()}
                {farmer && patecBlock && (
                  <Alert variant="destructive" className="mt-3">
                    <Ban className="h-4 w-4" />
                    <AlertTitle className="font-bold">
                      ⛔ Venda bloqueada — {patecBlock.title}
                    </AlertTitle>
                    <AlertDescription className="text-xs space-y-1 mt-1">
                      <p>{patecBlock.message}</p>
                      <p>
                        <strong>O que fazer:</strong> {patecBlock.hint}
                      </p>
                      {patecBlock.nextSeason && (
                        <p>
                          <strong>Próxima época:</strong>{" "}
                          {patecBlock.nextSeason.name} (a partir de{" "}
                          {fmtDate(patecBlock.nextSeason.start_date)}).
                        </p>
                      )}
                      {patecBlock.lastSeason && (
                        <p>
                          <strong>Última época:</strong>{" "}
                          {patecBlock.lastSeason.name} (terminou a{" "}
                          {fmtDate(patecBlock.lastSeason.end_date)}).
                        </p>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            {farmer && patecItems.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Package className="h-4 w-4" /> Itens do{" "}
                    {farmer.patec ? patecLabel(farmer.patec) : "PATEC"}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {["Insumos", "Pecuária", "Serviços"].map((cat) => {
                      const items = patecItems.filter(
                        (i) => i.category === cat,
                      );
                      if (items.length === 0) return null;
                      return (
                        <div key={cat} className="space-y-1">
                          <p className="text-xs font-semibold text-muted-foreground uppercase">
                            {cat}
                          </p>
                          {items.map((item) => {
                            const hasProduct = products.some(
                              (p) =>
                                p.patec_number === farmer!.patec &&
                                p.name.toLowerCase() ===
                                  item.name.toLowerCase() &&
                                p.stock > 0,
                            );
                            const hasProductNoStock =
                              !hasProduct &&
                              products.some(
                                (p) =>
                                  p.patec_number === farmer!.patec &&
                                  p.name.toLowerCase() ===
                                    item.name.toLowerCase(),
                              );
                            return (
                              <div
                                key={item.id}
                                className="flex items-center gap-1.5 text-xs"
                              >
                                {hasProduct ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : hasProductNoStock ? (
                                  <AlertTriangle className="h-3 w-3 text-amber-500" />
                                ) : (
                                  <AlertTriangle className="h-3 w-3 text-muted-foreground/40" />
                                )}
                                <span
                                  className={
                                    !hasProduct && !hasProductNoStock
                                      ? "text-muted-foreground"
                                      : ""
                                  }
                                >
                                  {item.name}
                                </span>
                                {hasProductNoStock && (
                                  <span className="text-[9px] text-amber-600 ml-auto">
                                    Sem stock
                                  </span>
                                )}
                                {!hasProduct && !hasProductNoStock && (
                                  <span className="text-[9px] text-muted-foreground ml-auto">
                                    Indisponível
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}

            {farmer && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Package className="h-4 w-4" /> Produtos Elegíveis
                    {farmer.patec && (
                      <Badge variant="outline" className="text-[10px]">
                        Filtrado por {patecLabel(farmer.patec)}
                      </Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Input
                    ref={productSearchRef}
                    placeholder="Pesquisar produto..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="mb-3"
                  />
                  {!farmer.patec ? (
                    <div className="flex items-center gap-2 p-4 bg-destructive/10 rounded-lg">
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                      <p className="text-sm text-destructive font-medium">
                        Este produtor não tem PATEC atribuído.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                      {getAvailableProducts().map((p) => {
                        const remaining = getRemainingLimit(p);
                        const inCart = cart.find((c) => c.product.id === p.id);
                        const noStock = p.stock === 0;
                        const disabled = remaining <= 0 || noStock;
                        return (
                          <div
                            key={p.id}
                            className={`relative p-3 rounded-lg border cursor-pointer transition-colors ${inCart ? "border-primary bg-primary/5" : "hover:border-primary/50"} ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                            onClick={() => !disabled && addToCart(p)}
                          >
                            {noStock && (
                              <span className="absolute top-1.5 right-1.5 text-[8px] font-bold px-1.5 py-0.5 rounded bg-destructive/15 text-destructive">
                                Sem stock
                              </span>
                            )}
                            <p className="font-medium text-sm truncate">
                              {p.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {Number(p.price).toLocaleString("pt-AO")} Kz/
                              {p.unit}
                            </p>
                            <p
                              className={`text-[10px] font-medium ${noStock ? "text-destructive" : p.stock <= (p.min_stock ?? 0) ? "text-warning" : "text-muted-foreground"}`}
                            >
                              Stock: {p.stock} {p.unit}
                            </p>
                            <div className="flex items-center justify-between mt-1">
                              <Badge variant="outline" className="text-[9px]">
                                {p.category}
                              </Badge>
                              {p.max_per_farmer_per_season && (
                                <span
                                  className={`text-[10px] font-medium ${remaining <= 0 ? "text-destructive" : "text-muted-foreground"}`}
                                >
                                  Resta: {Math.max(0, remaining)}
                                </span>
                              )}
                            </div>
                            {inCart && (
                              <div className="mt-1 text-[10px] text-primary font-bold">
                                No carrinho: {inCart.quantity}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {getAvailableProducts().length === 0 && (
                        <p className="col-span-full text-center text-muted-foreground py-4 text-sm">
                          Nenhum produto disponível
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right: Cart */}
          <div className="space-y-4">
            <Card className="sticky top-20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4" /> Carrinho
                  {cart.length > 0 && (
                    <Badge className="text-[10px]">{cart.length}</Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {patecBlock && (
                  <Alert
                    variant="destructive"
                    className="mb-3 sticky top-0 z-10"
                  >
                    <Ban className="h-4 w-4" />
                    <AlertTitle className="font-bold text-xs">
                      ⛔ Venda bloqueada — {patecBlock.title}
                    </AlertTitle>
                    <AlertDescription className="text-[11px] space-y-1 mt-1">
                      <p>{patecBlock.message}</p>
                      <p>
                        <strong>O que fazer:</strong> {patecBlock.hint}
                      </p>
                      {patecBlock.nextSeason && (
                        <p>
                          <strong>Próxima época:</strong>{" "}
                          {patecBlock.nextSeason.name} (a partir de{" "}
                          {fmtDate(patecBlock.nextSeason.start_date)}).
                        </p>
                      )}
                      {patecBlock.lastSeason && (
                        <p>
                          <strong>Última época:</strong>{" "}
                          {patecBlock.lastSeason.name} (terminou a{" "}
                          {fmtDate(patecBlock.lastSeason.end_date)}).
                        </p>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
                {cart.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    Carrinho vazio
                  </p>
                ) : (
                  <div className="space-y-2">
                    {cart.map((c) => (
                      <div
                        key={c.product.id}
                        className="flex items-center gap-2 p-2 rounded bg-muted/30"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">
                            {c.product.name}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {Number(c.product.price).toLocaleString("pt-AO")} Kz
                            × {c.quantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => updateQuantity(c.product.id, -1)}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <CartQtyInput
                            value={c.quantity}
                            unit={c.product.unit}
                            onCommit={(q) => setQuantity(c.product.id, q)}
                            className="border-input bg-background"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => updateQuantity(c.product.id, 1)}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-destructive"
                            onClick={() => removeFromCart(c.product.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ))}
                    <Separator className="my-2" />
                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>{cartSubtotal.toLocaleString("pt-AO")} Kz</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>IVA</span>
                        <span>{cartIva.toLocaleString("pt-AO")} Kz</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between font-bold text-base">
                        <span>Total</span>
                        <span>{cartTotal.toLocaleString("pt-AO")} Kz</span>
                      </div>
                      {farmer && (
                        <SaldoResumo
                          saldo={farmerBalance}
                          limites={limitesHoje}
                          total={cartTotal}
                          className="text-muted-foreground pt-1"
                        />
                      )}
                    </div>
                    <Button
                      className="w-full mt-3"
                      onClick={() => setConfirmOpen(true)}
                      disabled={
                        !farmer ||
                        cart.length === 0 ||
                        farmerBalance <= 0 ||
                        cartTotal > farmerBalance ||
                        isSimBlocked(farmer?.sim_status) ||
                        !!patecBlock ||
                        supplierHasSeries === false
                      }
                    >
                      <CreditCard className="h-4 w-4 mr-2" /> Processar
                      Pagamento
                    </Button>
                    {supplierHasSeries === false && (
                      <Alert variant="destructive" className="mt-2">
                        <Ban className="h-4 w-4" />
                        <AlertTitle className="text-xs font-bold">
                          ⛔ Fornecedor sem série de facturação
                        </AlertTitle>
                        <AlertDescription className="text-[11px]">
                          Este fornecedor ainda não configurou uma série própria
                          — não é possível facturar. Configure uma em Séries
                          antes de vender.
                        </AlertDescription>
                      </Alert>
                    )}
                    {farmer && isSimBlocked(farmer.sim_status) && (
                      <Alert variant="destructive" className="mt-2">
                        <Ban className="h-4 w-4" />
                        <AlertTitle className="text-xs font-bold">
                          ⛔ Pagamento recusado — SIM {farmer.sim_status}
                        </AlertTitle>
                        <AlertDescription className="text-[11px]">
                          {simStatusReason(farmer.sim_status)?.recomendacao}
                        </AlertDescription>
                      </Alert>
                    )}
                    {farmer && patecBlock && (
                      <Alert variant="destructive" className="mt-2">
                        <Ban className="h-4 w-4" />
                        <AlertTitle className="text-xs font-bold">
                          ⛔ Pagamento bloqueado — {patecBlock.title}
                        </AlertTitle>
                        <AlertDescription className="text-[11px]">
                          {patecBlock.message} {patecBlock.hint}
                        </AlertDescription>
                      </Alert>
                    )}
                    {farmer &&
                      (farmerBalance <= 0 || cartTotal > farmerBalance) && (
                        <p className="text-xs text-destructive text-center mt-2 font-medium">
                          ⚠ Saldo insuficiente
                        </p>
                      )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Venda</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="p-3 bg-muted/50 rounded-lg space-y-1">
              <p className="font-medium">{farmer?.full_name}</p>
              <p className="text-xs text-muted-foreground">
                {farmer?.code} •{" "}
                {farmer?.patec ? patecLabel(farmer.patec) : "Sem PATEC"} • Tel:{" "}
                {farmer?.phone || "—"}
              </p>
              {farmer?.patec && (farmer.patec_code || patecValidity) && (
                <p className="text-[11px] text-muted-foreground leading-tight">
                  {farmer.patec_code && (
                    <>
                      Código PATEC:{" "}
                      <span className="font-mono text-foreground">
                        {farmer.patec_code}
                      </span>
                    </>
                  )}
                  {patecValidity && (
                    <>
                      {" "}
                      · Válido até{" "}
                      <span className="font-mono text-foreground">
                        {fmtDate(patecValidity.endDate)}
                      </span>
                    </>
                  )}
                </p>
              )}
              {!farmer?.phone && (
                <p className="text-[11px] text-destructive">
                  Agricultor sem telefone — não é possível enviar OTP. Actualize
                  o contacto.
                </p>
              )}
            </div>
            <div className="space-y-1">
              {cart.map((c) => (
                <div
                  key={c.product.id}
                  className="flex justify-between text-sm"
                >
                  <span>
                    {c.product.name} × {c.quantity}
                  </span>
                  <span>
                    {(c.product.price * c.quantity).toLocaleString("pt-AO")} Kz
                  </span>
                </div>
              ))}
            </div>
            <Separator />
            <div className="flex justify-between font-bold text-lg">
              <span>Total</span>
              <span>{cartTotal.toLocaleString("pt-AO")} Kz</span>
            </div>
          </div>
          {patecBlock && (
            <Alert variant="destructive" className="mt-3">
              <Ban className="h-4 w-4" />
              <AlertTitle className="font-bold">
                ⛔ Venda bloqueada — {patecBlock.title}
              </AlertTitle>
              <AlertDescription className="text-xs space-y-1 mt-1">
                <p>{patecBlock.message}</p>
                <p>
                  <strong>O que fazer:</strong> {patecBlock.hint}
                </p>
                {patecBlock.nextSeason && (
                  <p>
                    <strong>Próxima época:</strong> {patecBlock.nextSeason.name}{" "}
                    (a partir de {fmtDate(patecBlock.nextSeason.start_date)}).
                  </p>
                )}
                {patecBlock.lastSeason && (
                  <p>
                    <strong>Última época:</strong> {patecBlock.lastSeason.name}{" "}
                    (terminou a {fmtDate(patecBlock.lastSeason.end_date)}).
                  </p>
                )}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={sendOtp}
              disabled={
                processing || otpSending || !!patecBlock || !farmer?.phone
              }
            >
              {otpSending ? "A enviar OTP..." : "Enviar OTP e Pagar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* OTP Dialog — verificação do agricultor antes do Push USSD Unitel Money */}
      <Dialog
        open={otpDialogOpen}
        onOpenChange={(o) => {
          if (otpStatus !== "sending" && otpStatus !== "verifying")
            setOtpDialogOpen(o);
        }}
      >
        <DialogContent
          onPointerDownOutside={(e) => {
            if (otpStatus === "sending" || otpStatus === "verifying")
              e.preventDefault();
          }}
          onEscapeKeyDown={(e) => {
            if (otpStatus === "sending" || otpStatus === "verifying")
              e.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Verificação do Agricultor
              {(() => {
                const map: Record<
                  typeof otpStatus,
                  { label: string; cls: string; dot: string }
                > = {
                  idle: {
                    label: "Aguardando",
                    cls: "bg-muted text-muted-foreground",
                    dot: "bg-muted-foreground",
                  },
                  sending: {
                    label: "A enviar SMS",
                    cls: "bg-info/10 text-info",
                    dot: "bg-info animate-pulse",
                  },
                  sent: {
                    label: "Enviado",
                    cls: "bg-warning/10 text-warning",
                    dot: "bg-warning",
                  },
                  verifying: {
                    label: "Em processamento",
                    cls: "bg-info/10 text-info",
                    dot: "bg-info animate-pulse",
                  },
                  verified: {
                    label: "Verificado",
                    cls: "bg-success/10 text-success",
                    dot: "bg-success",
                  },
                  expired: {
                    label: "Expirado",
                    cls: "bg-destructive/10 text-destructive",
                    dot: "bg-destructive",
                  },
                  failed: {
                    label: "Falhou",
                    cls: "bg-destructive/10 text-destructive",
                    dot: "bg-destructive",
                  },
                };
                const s = map[otpStatus];
                return (
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ${s.cls}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                    {s.label}
                  </span>
                );
              })()}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 relative">
            {/* Overlay de bloqueio durante envio/verificação */}
            {(otpStatus === "sending" || otpStatus === "verifying") && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-[1px] rounded-md">
                <Loader2 className="h-8 w-8 text-primary animate-spin" />
                <p className="text-sm font-medium text-foreground">
                  {otpStatus === "sending"
                    ? "A enviar SMS... por favor aguarde"
                    : "A validar pagamento... não feche"}
                </p>
                <p className="text-xs text-muted-foreground max-w-[16rem] text-center">
                  {otpStatus === "sending"
                    ? "O código está a ser gerado e enviado para o telefone do agricultor."
                    : "O pagamento está a ser processado. Interromper pode causar inconsistências."}
                </p>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Foi enviado um código de 6 dígitos por SMS para{" "}
              <strong className="text-foreground">
                {otpMaskedPhone || farmer?.phone}
              </strong>
              . Peça ao agricultor o código e introduza-o abaixo. Após validação
              será enviado um <em>Push USSD</em> para o agricultor confirmar o
              pagamento com o PIN Unitel Money.
            </p>
            {otpIdempotentReplay && (
              <Alert className="bg-info/10 border-info/30 text-info">
                <AlertTitle className="text-sm flex items-center gap-2">
                  <Check className="h-4 w-4" />
                  Pagamento já validado
                </AlertTitle>
                <AlertDescription className="text-xs">
                  Este pagamento foi confirmado anteriormente. A resposta está a
                  ser recuperada automaticamente para evitar duplicação.
                </AlertDescription>
              </Alert>
            )}
            {otpExpired && (
              <Alert variant="destructive">
                <AlertTitle className="text-sm">Código OTP expirado</AlertTitle>
                <AlertDescription className="text-xs">
                  O código deixou de ser válido por motivos de segurança. O
                  carrinho e o agricultor foram preservados — basta gerar um
                  novo código para retomar o pagamento.
                </AlertDescription>
              </Alert>
            )}
            <div>
              <input
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoFocus
                value={otpCode}
                disabled={
                  otpExpired ||
                  otpSecondsLeft === 0 ||
                  otpStatus === "sending" ||
                  otpStatus === "verifying"
                }
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="w-full text-center text-3xl tracking-[0.6em] font-mono py-3 rounded-md border bg-background disabled:opacity-50 disabled:cursor-not-allowed"
                placeholder="••••••"
              />
              <div className="flex items-center justify-between mt-2 text-xs text-muted-foreground">
                <span>
                  {otpExpired || otpSecondsLeft === 0 ? (
                    <strong className="text-destructive">Expirado</strong>
                  ) : (
                    <>
                      Expira em:{" "}
                      <strong
                        className={
                          otpSecondsLeft < 30
                            ? "text-destructive"
                            : "text-foreground"
                        }
                      >
                        {Math.floor(otpSecondsLeft / 60)}:
                        {String(otpSecondsLeft % 60).padStart(2, "0")}
                      </strong>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={sendOtp}
                  disabled={
                    otpSending ||
                    otpStatus === "verifying" ||
                    otpResendCooldown > 0
                  }
                  className="text-primary hover:underline disabled:opacity-50 disabled:no-underline"
                >
                  {otpResendCooldown > 0
                    ? `Reenviar SMS (${otpResendCooldown}s)`
                    : otpSending
                      ? "A enviar..."
                      : "Reenviar SMS"}
                </button>
              </div>
              {otpAttemptsLeft !== null && otpAttemptsLeft < 5 && (
                <p className="mt-1 text-xs text-warning">
                  Tentativas restantes: <strong>{otpAttemptsLeft}</strong>
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOtpDialogOpen(false)}
              disabled={otpStatus === "sending" || otpStatus === "verifying"}
            >
              Cancelar
            </Button>
            {otpExpired || otpSecondsLeft === 0 ? (
              <Button
                onClick={sendOtp}
                disabled={
                  otpSending ||
                  otpStatus === "verifying" ||
                  otpResendCooldown > 0
                }
                className="bg-[hsl(45,70%,40%)] text-[hsl(220,20%,10%)] hover:bg-[hsl(45,75%,45%)]"
              >
                {otpSending
                  ? "A reenviar..."
                  : otpResendCooldown > 0
                    ? `Aguarde ${otpResendCooldown}s`
                    : "Gerar novo OTP"}
              </Button>
            ) : (
              <Button
                onClick={verifyOtpAndPay}
                disabled={
                  otpVerifying ||
                  otpProcessingLocked ||
                  otpStatus === "sending" ||
                  otpCode.length !== 6
                }
              >
                {otpVerifying || otpProcessingLocked
                  ? "A validar..."
                  : "Validar e Pagar"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plano de pagamento parcelar */}
        <Dialog open={planoOpen && !!vendaActual} onOpenChange={setPlanoOpen}>
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Plano de pagamento</DialogTitle>
            </DialogHeader>
            {vendaActual && (
              <PlanoPagamento
                venda={vendaActual}
                onPagar={pagarProximaParcela}
                onCancelar={cancelarVendaAberta}
                onVerDocumento={verDocumentoDaVenda}
                onContinuarDepois={continuarVendaNoutroDia}
                onVerificar={() => verificarPedidoEmCurso(false)}
                aVerificar={planoVerificando}
                aProcessar={planoBusy}
              />
            )}
          </DialogContent>
        </Dialog>

        {/* Wallet Dialog — STK Push do PIN da carteira Money do agricultor */}
      <Dialog
        open={walletDialogOpen}
        onOpenChange={(o) => {
          // Não permite fechar por click-outside enquanto aguardamos o PIN.
          if (
            !o &&
            (walletStatus === "connecting" || walletStatus === "awaiting_pin")
          )
            return;
          setWalletDialogOpen(o);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-primary" />
              Confirmação na carteira Money
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Agricultor</span>
                <span className="font-medium">{farmer?.full_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Telemóvel</span>
                <span className="font-mono">{maskPhone(farmer?.phone)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Parcela</span>
                <span className="font-semibold">
                  {walletValor.toLocaleString("pt-AO")} Kz
                </span>
              </div>
            </div>

            {walletStatus === "connecting" && (
              <Alert>
                <Loader2 className="h-4 w-4 animate-spin" />
                <AlertTitle>A conectar à carteira Money…</AlertTitle>
                <AlertDescription>
                  A enviar pedido de confirmação para o telemóvel do agricultor.
                </AlertDescription>
              </Alert>
            )}

            {walletStatus === "awaiting_pin" && (
              <Alert className="border-primary/40">
                <Smartphone className="h-4 w-4 text-primary" />
                <AlertTitle>
                  Aguardando PIN no telemóvel — {walletSecondsLeft}s
                </AlertTitle>
                <AlertDescription>
                  O agricultor recebeu um pedido no telemóvel. Peça-lhe para
                  abrir a notificação Unitel Money e introduzir o PIN da
                  carteira para autorizar o pagamento.
                </AlertDescription>
              </Alert>
            )}

            {walletStatus === "paid" && (
              <Alert className="border-success/40 bg-success/10">
                <Check className="h-4 w-4 text-success" />
                <AlertTitle>Pagamento confirmado</AlertTitle>
                <AlertDescription>
                  PIN aceite. A registar a venda…
                </AlertDescription>
              </Alert>
            )}

            {walletStatus === "failed" && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Pagamento não concluído</AlertTitle>
                <AlertDescription>
                  {walletError ||
                    "O agricultor recusou ou ocorreu um erro na carteira Money."}
                  {walletErrorDetail && (
                    <span className="block mt-1 text-xs opacity-80">{walletErrorDetail}</span>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {walletStatus === "timeout" && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Tempo esgotado</AlertTitle>
                <AlertDescription>
                  O agricultor não introduziu o PIN dentro do tempo limite.
                </AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            {(walletStatus === "awaiting_pin" ||
              walletStatus === "connecting") && (
              <Button variant="outline" onClick={cancelWalletPayment}>
                Cancelar
              </Button>
            )}
            {(walletStatus === "failed" || walletStatus === "timeout") && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setWalletDialogOpen(false);
                    setWalletStatus("idle");
                  }}
                >
                  Fechar
                </Button>
                <Button onClick={resendWalletPayment}>Reenviar pedido</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receipt Dialog */}
      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent>
          <div className="text-center space-y-3">
            <div
              className={`h-16 w-16 rounded-full flex items-center justify-center mx-auto ${paymentStatus === "paid" ? "bg-primary/10" : paymentStatus === "failed" ? "bg-destructive/10" : "bg-muted"}`}
            >
              {paymentStatus === "polling" ? (
                <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              ) : paymentStatus === "paid" ? (
                <Check className="h-8 w-8 text-primary" />
              ) : paymentStatus === "failed" ? (
                <AlertTriangle className="h-8 w-8 text-destructive" />
              ) : (
                <Check className="h-8 w-8 text-primary" />
              )}
            </div>
            <h2 className="text-lg font-bold">
              {paymentStatus === "polling"
                ? "Aguardando Pagamento..."
                : paymentStatus === "paid"
                  ? "Pagamento Confirmado!"
                  : paymentStatus === "failed"
                    ? "Pagamento Falhou"
                    : "Venda Registada!"}
            </h2>
            <p className="text-sm text-muted-foreground">
              Código:{" "}
              <span className="font-mono font-bold">{lastSaleCode}</span>
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setShowInvoice(true)}
                disabled={!invoiceData}
              >
                <Printer className="h-4 w-4 mr-1" /> Ver Factura
              </Button>
              <Button
                onClick={() => {
                  setReceiptOpen(false);
                  setFarmer(null);
                  setPatecBlock(null);
                  setPatecValidity(null);
                  setFarmerSearch("");
                  setPaymentStatus("idle");
                  setInvoiceData(null);
                  setPatecItems([]);
                }}
                className="flex-1"
              >
                Nova Venda
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Invoice Dialog */}
      <Dialog open={showInvoice} onOpenChange={setShowInvoice}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{invoiceData?.document_type === "RC" ? "Recibo" : invoiceData?.document_type === "FT" ? "Factura" : "Factura / Recibo"}</DialogTitle>
          </DialogHeader>
          {invoiceData && (
            <InvoicePDF data={invoiceData} qrContent={invoiceQR} />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={contactConfirmOpen}
        onOpenChange={setContactConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Send className="h-4 w-4 text-primary" /> Contactar gestor
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm">
                <p>
                  Esta ocorrência será enviada via sino in-app aos gestores
                  selecionados. Confirma o envio?
                </p>
                {farmer &&
                  (() => {
                    const r = simStatusReason(farmer.sim_status);
                    return (
                      <div className="rounded-md border bg-muted/40 p-3 space-y-1 text-xs">
                        <p>
                          <strong>Agricultor:</strong> {farmer.full_name}
                        </p>
                        <p>
                          <strong>Código:</strong> {farmer.code}
                        </p>
                        {farmer.phone && (
                          <p>
                            <strong>Telefone:</strong> {farmer.phone}
                          </p>
                        )}
                        <p>
                          <strong>Estado do SIM:</strong> {farmer.sim_status}
                        </p>
                        {r && (
                          <p>
                            <strong>Motivo:</strong> {r.reason}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold">
                      Destinatários
                    </Label>
                    <Select
                      value={managerRoleFilter}
                      onValueChange={setManagerRoleFilter}
                      disabled={managersLoading || managers.length === 0}
                    >
                      <SelectTrigger className="h-8 w-[180px] text-xs">
                        <SelectValue placeholder="Todas as funções" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__all__">
                          Todas as funções
                        </SelectItem>
                        {availableManagerRoles.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="rounded-md border bg-background max-h-44 overflow-auto">
                    {managersLoading ? (
                      <p className="p-3 text-xs text-muted-foreground">
                        A carregar gestores…
                      </p>
                    ) : filteredManagers.length === 0 ? (
                      <p className="p-3 text-xs text-muted-foreground">
                        Sem gestores para esta função.
                      </p>
                    ) : (
                      <ul className="divide-y">
                        {filteredManagers.map((m) => (
                          <li
                            key={`${m.user_id}-${m.role}`}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
                          >
                            <span className="truncate">
                              {m.full_name || "(sem nome)"}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {m.role}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {filteredManagers.length} destinatário(s){" "}
                    {managerRoleFilter !== "__all__"
                      ? `com função "${managerRoleFilter}"`
                      : "no total"}
                    .
                  </p>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={contactingManager}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={
                contactingManager || !farmer || filteredManagers.length === 0
              }
              onClick={async (e) => {
                e.preventDefault();
                if (!farmer) return;
                await contactarGestor(farmer);
                setContactConfirmOpen(false);
              }}
            >
              <Send className="h-4 w-4 mr-2" />
              {contactingManager
                ? "A enviar…"
                : `Enviar a ${filteredManagers.length}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Mosap3PayPOS;
