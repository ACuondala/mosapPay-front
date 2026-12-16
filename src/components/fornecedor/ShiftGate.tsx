import { useEffect, useState } from "react";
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
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  LogOut,
  Clock,
  AlertTriangle,
  Monitor,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { usePosShift, PosShiftSession } from "@/hooks/usePosShift";
import { getErrorMessage } from "@/integrations/api/client";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";

interface ShiftGateProps {
  onShiftReady: (s: PosShiftSession) => void;
  /** Há uma venda em curso agora (carrinho, a processar, PIN/OTP) — bloqueia
   * o fecho explícito do turno enquanto for true (ver requestClose abaixo).
   * Fechar a aba/browser nunca fecha o turno sozinho — ver usePosShift. */
  saleInProgress?: boolean;
  /** Recebe a acção "fechar turno e sair" — o kiosk (fullscreen) cobre este
   * ecrã por completo, por isso o botão de sair tem de viver lá dentro. */
  children: (closeShiftAndLogout: () => void) => React.ReactNode;
}

const ShiftGate = ({
  onShiftReady,
  saleInProgress = false,
  children,
}: ShiftGateProps) => {
  const { shift, seller, terminals, loadingOptions, loadError, reload, open, close } =
    usePosShift();
  const freeTerminals = terminals.filter((t) => !t.busy_by);
  const { clearSession } = useAuth();
  const [selectedPosId, setSelectedPosId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  useEffect(() => {
    if (shift) onShiftReady(shift);
  }, [shift, onShiftReady]);

  // Pré-selecciona quando só há um terminal disponível — o vendedor ainda
  // tem de confirmar clicando "Iniciar turno".
  useEffect(() => {
    if (freeTerminals.length === 1 && !selectedPosId)
      setSelectedPosId(freeTerminals[0].id);
  }, [freeTerminals, selectedPosId]);

  const handleStart = async () => {
    if (!selectedPosId) return;
    setBusy(true);
    setError(null);
    try {
      await open(selectedPosId);
    } catch (e) {
      setError(getErrorMessage(e));
      setSelectedPosId("");
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async () => {
    setBusy(true);
    try {
      await close();
      toast.success("Turno fechado");
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setBusy(false);
      setCloseConfirmOpen(false);
    }
  };

  // Pedido do utilizador: não deixa fechar o turno a meio de uma venda — tem
  // de terminar a venda primeiro. Só depois é que o botão realmente abre a
  // confirmação de fecho.
  const requestClose = () => {
    if (saleInProgress) {
      toast.error("Termine a venda em curso antes de fechar o turno.");
      return;
    }
    setCloseConfirmOpen(true);
  };

  if (shift) {
    return (
      <div>
        <div className="bg-success/10 border border-success/30 rounded-lg p-3 mb-4 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-success/20 rounded-full p-2">
              <Clock className="h-4 w-4 text-success" />
            </div>
            <div className="text-sm">
              <p className="font-medium">
                Turno aberto ·{" "}
                <span className="text-success">{shift.seller_name}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Aberto há{" "}
                {formatDistanceToNow(new Date(shift.opened_at), { locale: pt })}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={requestClose}
            disabled={busy}
            title={
              saleInProgress
                ? "Termine a venda em curso antes de fechar o turno"
                : undefined
            }
          >
            <LogOut className="h-3.5 w-3.5 mr-1.5" /> Fechar turno e sair
          </Button>
        </div>
        {children(requestClose)}

        <AlertDialog open={closeConfirmOpen} onOpenChange={setCloseConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Fechar o turno e terminar sessão?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Não vai poder registar mais vendas até voltar a entrar.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleClose} disabled={busy}>
                {busy ? "A fechar…" : "Fechar turno e sair"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 space-y-4 text-center">
        {loadingOptions ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <p className="text-sm text-muted-foreground">
              A carregar terminais disponíveis…
            </p>
          </>
        ) : loadError ? (
          <>
            <div className="bg-destructive/10 rounded-full p-3 w-fit mx-auto">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <h2 className="text-lg font-bold font-heading">
              Não foi possível abrir o terminal
            </h2>
            <p className="text-sm text-muted-foreground">{loadError}</p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => void reload()}>
                Tentar novamente
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => clearSession("/auth?profile=fornecedor")}
              >
                Sair
              </Button>
            </div>
          </>
        ) : error ? (
          <>
            <div className="bg-destructive/10 rounded-full p-3 w-fit mx-auto">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <h2 className="text-lg font-bold font-heading">
              Não foi possível abrir o turno
            </h2>
            <p className="text-sm text-muted-foreground">{error}</p>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={() => setError(null)}
                disabled={busy}
              >
                Escolher terminal
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => clearSession("/auth?profile=fornecedor")}
              >
                Sair
              </Button>
            </div>
          </>
        ) : !seller || terminals.length === 0 ? (
          <>
            <div className="bg-destructive/10 rounded-full p-3 w-fit mx-auto">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <h2 className="text-lg font-bold font-heading">
              Sem terminais disponíveis
            </h2>
            <p className="text-sm text-muted-foreground">
              {!seller?.store_id
                ? "A sua conta não está ligada a nenhuma loja. Contacte o gestor."
                : "Não há terminais POS activos na sua loja. Contacte o gestor."}
            </p>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => clearSession("/auth?profile=fornecedor")}
            >
              Sair
            </Button>
          </>
        ) : (
          <>
            <div className="bg-primary/10 rounded-full p-3 w-fit mx-auto">
              <Monitor className="h-6 w-6 text-primary" />
            </div>
            <h2 className="text-lg font-bold font-heading">
              Escolha o seu terminal
            </h2>
            <p className="text-sm text-muted-foreground">
              Olá, {seller.full_name}. Seleccione o terminal POS
              {seller.store_name ? ` da loja ${seller.store_name}` : ""} onde
              vai trabalhar hoje.
            </p>
            <Select value={selectedPosId} onValueChange={setSelectedPosId}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar terminal" />
              </SelectTrigger>
              <SelectContent>
                {terminals.map((t) => (
                  <SelectItem key={t.id} value={t.id} disabled={!!t.busy_by}>
                    {t.pos_code}
                    {t.label ? ` — ${t.label}` : ""}
                    {t.busy_by ? ` (em uso por ${t.busy_by})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              className="w-full"
              onClick={handleStart}
              disabled={!selectedPosId || busy}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              Iniciar turno
            </Button>
          </>
        )}
      </Card>
    </div>
  );
};

export default ShiftGate;
