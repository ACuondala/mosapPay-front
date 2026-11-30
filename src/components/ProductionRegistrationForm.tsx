import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getErrorMessage } from "@/integrations/api/client";
import { farmerProfileApi, type ProfileOptions, type ProfileParcel, type ProfileProduction } from "@/integrations/api/farmerProfile";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface ProductionRegistrationFormProps {
  farmerId: string;
  /** Parcelas do perfil, com a área livre e as culturas ainda sem produção. */
  parcels: ProfileParcel[];
  options: Pick<ProfileOptions, "cultures" | "production_phases" | "production_statuses">;
  onSuccess: () => void;
  editData?: ProfileProduction | null;
}

/**
 * O código da produção, a primeira fase e as regras da parcela (cultura da
 * parcela, área livre) ficam na API; aqui só se mostram os valores dela.
 */
const ProductionRegistrationForm = ({ farmerId, parcels, options, onSuccess, editData }: ProductionRegistrationFormProps) => {
  const isEditing = !!editData;
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    parcelId: "",
    culture: "",
    area: "",
    plantedDate: "",
    expectedHarvest: "",
    estimatedYield: "",
    actualYield: "",
    currentPhase: "Sementeira",
    status: "Semeada",
    technician: "",
    notes: "",
  });

  useEffect(() => {
    if (editData) {
      setForm({
        parcelId: editData.parcel_id ?? "",
        culture: editData.culture,
        area: editData.area != null ? String(editData.area) : "",
        plantedDate: editData.planted_date ?? "",
        expectedHarvest: editData.expected_harvest ?? "",
        estimatedYield: editData.estimated_yield != null ? String(editData.estimated_yield) : "",
        actualYield: editData.actual_yield != null ? String(editData.actual_yield) : "",
        currentPhase: editData.current_phase || "Sementeira",
        status: editData.status || "Semeada",
        technician: editData.technician ?? "",
        notes: "",
      });
    }
  }, [editData]);

  const selectedParcel = parcels.find((p) => p.id === form.parcelId);
  // Na edição, a própria produção ainda conta como ocupada na parcela de origem.
  const ownOnParcel = editData && selectedParcel && editData.parcel_id === selectedParcel.id;
  const parcelRemaining = selectedParcel ? selectedParcel.remaining_area + (ownOnParcel ? editData!.area ?? 0 : 0) : null;
  const cultureOptions = selectedParcel
    ? [...(ownOnParcel ? [editData!.culture] : []), ...selectedParcel.available_cultures]
    : options.cultures;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        culture: form.culture,
        parcel_id: form.parcelId || null,
        area: form.area || null,
        planted_date: form.plantedDate || null,
        expected_harvest: form.expectedHarvest || null,
        estimated_yield: form.estimatedYield || null,
        actual_yield: form.actualYield || null,
        status: form.status,
        current_phase: form.currentPhase,
        technician: form.technician || null,
        notes: form.notes || null,
      };

      if (isEditing) {
        await farmerProfileApi.updateProduction(editData!.id, payload);
        toast.success("Produção actualizada com sucesso!");
      } else {
        await farmerProfileApi.createProduction(farmerId, payload);
        toast.success("Produção registada com sucesso!");
      }
      onSuccess();
    } catch (err) {
      toast.error(`Erro ao ${isEditing ? "actualizar" : "registar"} produção: ` + getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 py-2">
      {parcels.length > 0 && (
        <div className="space-y-2">
          <Label>Parcela *</Label>
          <Select value={form.parcelId} onValueChange={(v) => setForm({ ...form, parcelId: v, culture: "", area: "" })}>
            <SelectTrigger><SelectValue placeholder="Associar a uma parcela" /></SelectTrigger>
            <SelectContent>
              {parcels.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.parcel_code} — {p.area} ha (livre: {p.remaining_area} ha)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedParcel ? (
            <p className="text-[11px] text-muted-foreground">
              Área disponível nesta parcela: <strong>{parcelRemaining} ha</strong> de {selectedParcel.area} ha
              {selectedParcel.used_area > 0 && ` (${selectedParcel.used_area} ha já ocupada)`}. Sem área indicada, fica com a área livre.
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">Seleccione a parcela para escolher a cultura.</p>
          )}
        </div>
      )}

      {/* Sem parcela seleccionada não há como saber que culturas o produtor
          pratica ali nem quais já têm produção registada — por isso a
          Cultura só aparece depois de escolhida a parcela (excepto quando o
          produtor não tem nenhuma parcela registada). */}
      {(parcels.length === 0 || selectedParcel) && (
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Cultura *</Label>
          <Select value={form.culture} onValueChange={(v) => setForm({ ...form, culture: v })} disabled={cultureOptions.length === 0}>
            <SelectTrigger><SelectValue placeholder={cultureOptions.length === 0 ? "Sem culturas por registar" : "Selecionar cultura"} /></SelectTrigger>
            <SelectContent>
              {cultureOptions.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedParcel && cultureOptions.length === 0 && (
            <p className="text-[11px] text-muted-foreground">Todas as culturas desta parcela já têm produção registada.</p>
          )}
        </div>
        <div className="space-y-2">
          <Label>Área *</Label>
          <Input
            type="number"
            min="0"
            step="any"
            placeholder={parcelRemaining != null ? String(parcelRemaining) : "Ex: 1"}
            value={form.area}
            onChange={(e) => setForm({ ...form, area: e.target.value })}
          />
        </div>
      </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Data de Sementeira</Label>
          <Input type="date" value={form.plantedDate} onChange={(e) => setForm({ ...form, plantedDate: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Colheita Prevista</Label>
          <Input type="date" value={form.expectedHarvest} onChange={(e) => setForm({ ...form, expectedHarvest: e.target.value })} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Fase Actual</Label>
          <Select value={form.currentPhase} onValueChange={(v) => setForm({ ...form, currentPhase: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.production_phases.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Estado</Label>
          <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.production_statuses.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Produção Estimada</Label>
          <Input type="number" min="0" step="any" placeholder="Kg, ex.: 1500" value={form.estimatedYield} onChange={(e) => setForm({ ...form, estimatedYield: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label>Técnico Responsável</Label>
          <Input placeholder="Nome do extensionista" value={form.technician} onChange={(e) => setForm({ ...form, technician: e.target.value })} />
        </div>
      </div>

      {isEditing && (
        <div className="space-y-2">
          <Label>Produção Real</Label>
          <Input type="number" min="0" step="any" placeholder="Kg, ex.: 1400" value={form.actualYield} onChange={(e) => setForm({ ...form, actualYield: e.target.value })} />
        </div>
      )}

      {(!isEditing || form.currentPhase !== editData?.current_phase) && (
        <div className="space-y-2">
          <Label>Observações {isEditing && "da nova fase"}</Label>
          <Textarea rows={2} placeholder="Notas iniciais da produção…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      )}

      <Button type="submit" disabled={loading} className="w-full">
        {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
        {isEditing ? "Guardar Alterações" : "Registar Produção"}
      </Button>
    </form>
  );
};

export default ProductionRegistrationForm;
