import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { SIM_STATUSES, simCardsApi, type SimStatus } from "@/integrations/api/simCards";
import { toast } from "sonner";

type Farmer = {
  id: string;
  full_name: string;
  phone: string | null;
  sim_status: string | null;
};

/** A API grava o estado, o histórico do SIM e a auditoria numa só operação. */
export function EditarSimStatusDialog({
  farmer,
  open,
  onOpenChange,
  onSaved,
}: {
  farmer: Farmer | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved?: () => void;
}) {
  const [status, setStatus] = useState<SimStatus>("Desconhecido");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && farmer) {
      setStatus((SIM_STATUSES as readonly string[]).includes(farmer.sim_status ?? "") ? (farmer.sim_status as SimStatus) : "Desconhecido");
      setNotes("");
      setError(null);
    }
  }, [open, farmer]);

  const handleSave = async () => {
    if (!farmer) return;
    setSaving(true);
    setError(null);
    try {
      await simCardsApi.updateStatus(farmer.id, { sim_status: status, notes: notes.trim() || null });
      toast.success(`Estado SIM actualizado para ${status}`);
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setError(getFieldErrors(e).sim_status ?? getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Alterar Estado do SIM</DialogTitle>
          <DialogDescription>
            {farmer?.full_name} · {farmer?.phone || "sem telefone"}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Novo estado</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as SimStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SIM_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Notas (opcional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Motivo da alteração…"
              maxLength={1000}
              rows={3}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving || status === farmer?.sim_status}>
            {saving ? "A guardar…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
