import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { getErrorMessage } from "@/integrations/api/client";
import { farmerProfileApi, type ProfileLivestock, type ProfileOptions } from "@/integrations/api/farmerProfile";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Beef, HeartPulse, Milk, Loader2, Pencil, Trash2, Plus } from "lucide-react";
import { UnitSelect } from "@/components/ui/unit-select";

const animalSchema = z.object({
  species: z.string().min(1, "Seleccione a espécie"),
  breed: z.string().max(100).optional(),
  quantity: z.coerce.number().min(1, "Quantidade mínima: 1").max(99999),
  male_count: z.coerce.number().min(0).max(99999),
  female_count: z.coerce.number().min(0).max(99999),
  young_count: z.coerce.number().min(0).max(99999),
  pasture_area: z.string().max(50).optional(),
  infrastructure_notes: z.string().max(500).optional(),
});

const healthSchema = z.object({
  livestock_id: z.string().min(1, "Seleccione o animal"),
  record_type: z.string().min(1, "Seleccione o tipo"),
  description: z.string().min(1, "Descrição obrigatória").max(500),
  date: z.string().min(1, "Data obrigatória"),
  quantity_affected: z.coerce.number().min(1).max(99999),
  veterinarian: z.string().max(200).optional(),
  cost: z.coerce.number().min(0).optional(),
  notes: z.string().max(500).optional(),
});

const productionSchema = z.object({
  livestock_id: z.string().min(1, "Seleccione o animal"),
  product_type: z.string().min(1, "Tipo de produto obrigatório").max(100),
  quantity: z.coerce.number().min(0.01, "Quantidade obrigatória"),
  unit: z.string().min(1, "Unidade obrigatória").max(50),
  period_start: z.string().min(1, "Data início obrigatória"),
  period_end: z.string().min(1, "Data fim obrigatória"),
  revenue: z.coerce.number().min(0).optional(),
  notes: z.string().max(500).optional(),
});

type AnimalForm = z.infer<typeof animalSchema>;
type HealthForm = z.infer<typeof healthSchema>;
type ProductionForm = z.infer<typeof productionSchema>;

interface Props {
  farmerId: string;
  existingLivestock: ProfileLivestock[];
  options: Pick<ProfileOptions, "species" | "health_types" | "product_types">;
  editData?: ProfileLivestock | null;
  /** Depois de registar ou alterar o animal. */
  onSuccess: () => void;
  /**
   * Depois de um registo de saúde ou de produção (recarregar o perfil sem
   * fechar o diálogo). Sem ele, usa onSuccess.
   */
  onRecordAdded?: () => void;
}

const formatDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
};
const formatNumber = (n: number) => n.toLocaleString("pt-AO");

/** As regras (machos + fêmeas ≤ total, mortalidade tira do efetivo) ficam na API. */
export default function LivestockRegistrationForm({ farmerId, existingLivestock, options, editData, onSuccess, onRecordAdded }: Props) {
  const afterRecord = onRecordAdded ?? onSuccess;
  const isEditing = !!editData;
  const [activeTab, setActiveTab] = useState("animal");
  const [submitting, setSubmitting] = useState(false);

  const animalForm = useForm<AnimalForm>({
    resolver: zodResolver(animalSchema),
    defaultValues: { quantity: 1, male_count: 0, female_count: 0, young_count: 0 },
  });

  // A edição reutiliza o mesmo formulário de registo — só se pré-enche com
  // os valores actuais do animal (o Select de espécie fica controlado por
  // watch() abaixo para que o valor pré-preenchido apareça mesmo sem o
  // utilizador voltar a escolher).
  useEffect(() => {
    if (editData) {
      animalForm.reset({
        species: editData.species,
        breed: editData.breed || undefined,
        quantity: editData.quantity,
        male_count: editData.male_count,
        female_count: editData.female_count,
        young_count: editData.young_count,
        pasture_area: editData.pasture_area != null ? String(editData.pasture_area) : undefined,
        infrastructure_notes: editData.infrastructure_notes || undefined,
      });
    }
  }, [editData]);

  const healthForm = useForm<HealthForm>({
    resolver: zodResolver(healthSchema),
    defaultValues: { livestock_id: editData?.id ?? "", quantity_affected: 1, date: new Date().toISOString().split("T")[0] },
  });

  const productionForm = useForm<ProductionForm>({
    resolver: zodResolver(productionSchema),
    defaultValues: { livestock_id: editData?.id ?? "" },
  });

  // Registos já guardados do animal escolhido. Vêm de `existingLivestock`
  // (o perfil recarregado), por isso aparecem logo depois de registar.
  const healthAnimalId = healthForm.watch("livestock_id");
  const productionAnimalId = productionForm.watch("livestock_id");
  const healthRecords = existingLivestock.find((l) => l.id === healthAnimalId)?.health_records ?? [];
  const productionRecords = existingLivestock.find((l) => l.id === productionAnimalId)?.production_records ?? [];

  // Registo a ser alterado (null = registar um novo).
  const [editingHealthId, setEditingHealthId] = useState<string | null>(null);
  const [editingProductionId, setEditingProductionId] = useState<string | null>(null);
  const today = () => new Date().toISOString().split("T")[0];

  type HealthRecord = ProfileLivestock["health_records"][number];
  type ProductionRecord = ProfileLivestock["production_records"][number];

  const loadHealth = (animalId: string, r: HealthRecord | null) => {
    setEditingHealthId(r?.id ?? null);
    healthForm.reset(r ? {
      livestock_id: animalId,
      record_type: r.record_type,
      description: r.description,
      date: r.date,
      quantity_affected: r.quantity_affected,
      veterinarian: r.veterinarian ?? "",
      cost: r.cost ?? undefined,
      notes: r.notes ?? "",
    } : { livestock_id: animalId, record_type: "", description: "", date: today(), quantity_affected: 1, veterinarian: "", cost: undefined, notes: "" });
  };

  const loadProduction = (animalId: string, r: ProductionRecord | null) => {
    setEditingProductionId(r?.id ?? null);
    productionForm.reset(r ? {
      livestock_id: animalId,
      product_type: r.product_type,
      quantity: r.quantity,
      unit: r.unit,
      period_start: r.period_start,
      period_end: r.period_end,
      revenue: r.revenue ?? undefined,
      notes: r.notes ?? "",
    } : { livestock_id: animalId, product_type: "", quantity: undefined, unit: "", period_start: "", period_end: "", revenue: undefined, notes: "" });
  };

  // Ao editar um animal, os separadores abrem com o registo mais recente
  // preenchido (em vez de vazios); "Novo registo" limpa o formulário.
  useEffect(() => {
    if (!editData) return;
    const animal = existingLivestock.find((l) => l.id === editData.id);
    loadHealth(editData.id, animal?.health_records[0] ?? null);
    loadProduction(editData.id, animal?.production_records[0] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editData?.id]);

  const removeHealth = async (r: HealthRecord) => {
    if (!window.confirm(`Apagar o registo "${r.record_type}" de ${formatDate(r.date)}?`)) return;
    try {
      await farmerProfileApi.deleteLivestockHealth(r.id);
      toast.success("Registo de saúde apagado");
      if (editingHealthId === r.id) loadHealth(healthAnimalId, null);
      afterRecord();
    } catch (err) {
      toast.error("Erro ao apagar: " + getErrorMessage(err));
    }
  };

  const removeProduction = async (r: ProductionRecord) => {
    if (!window.confirm(`Apagar a produção de ${r.product_type} (${formatDate(r.period_start)} a ${formatDate(r.period_end)})?`)) return;
    try {
      await farmerProfileApi.deleteLivestockProduction(r.id);
      toast.success("Produção apagada");
      if (editingProductionId === r.id) loadProduction(productionAnimalId, null);
      afterRecord();
    } catch (err) {
      toast.error("Erro ao apagar: " + getErrorMessage(err));
    }
  };

  const onSubmitAnimal = async (data: AnimalForm) => {
    setSubmitting(true);
    try {
      const payload = {
        species: data.species,
        breed: data.breed || null,
        quantity: data.quantity,
        male_count: data.male_count,
        female_count: data.female_count,
        young_count: data.young_count,
        pasture_area: data.pasture_area || null,
        infrastructure_notes: data.infrastructure_notes || null,
      };
      if (editData) {
        await farmerProfileApi.updateLivestock(editData.id, payload);
        toast.success("Animal actualizado com sucesso!");
      } else {
        await farmerProfileApi.createLivestock(farmerId, payload);
        toast.success("Animal registado com sucesso!");
        animalForm.reset();
      }
      onSuccess();
    } catch (err) {
      toast.error(`Erro ao ${editData ? "actualizar" : "registar"} animal: ` + getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmitHealth = async (data: HealthForm) => {
    setSubmitting(true);
    try {
      const payload = {
        record_type: data.record_type,
        description: data.description,
        date: data.date,
        quantity_affected: data.quantity_affected,
        veterinarian: data.veterinarian || null,
        cost: data.cost || null,
        notes: data.notes || null,
      };
      if (editingHealthId) {
        await farmerProfileApi.updateLivestockHealth(editingHealthId, payload);
        toast.success("Registo de saúde actualizado!");
      } else {
        await farmerProfileApi.addLivestockHealth(data.livestock_id, payload);
        toast.success("Registo de saúde adicionado!");
        loadHealth(data.livestock_id, null);
      }
      afterRecord();
    } catch (err) {
      toast.error("Erro ao registar saúde: " + getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmitProduction = async (data: ProductionForm) => {
    setSubmitting(true);
    try {
      const payload = {
        product_type: data.product_type,
        quantity: data.quantity,
        unit: data.unit,
        period_start: data.period_start,
        period_end: data.period_end,
        revenue: data.revenue || null,
        notes: data.notes || null,
      };
      if (editingProductionId) {
        await farmerProfileApi.updateLivestockProduction(editingProductionId, payload);
        toast.success("Produção actualizada!");
      } else {
        await farmerProfileApi.addLivestockProduction(data.livestock_id, payload);
        toast.success("Produção registada com sucesso!");
        loadProduction(data.livestock_id, null);
      }
      afterRecord();
    } catch (err) {
      toast.error("Erro ao registar produção: " + getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="animal" className="flex items-center gap-1.5 text-xs sm:text-sm">
          <Beef className="h-4 w-4" /> Animal
        </TabsTrigger>
        <TabsTrigger value="health" className="flex items-center gap-1.5 text-xs sm:text-sm">
          <HeartPulse className="h-4 w-4" /> Saúde
        </TabsTrigger>
        <TabsTrigger value="production" className="flex items-center gap-1.5 text-xs sm:text-sm">
          <Milk className="h-4 w-4" /> Produção
        </TabsTrigger>
      </TabsList>

      {/* Animal Registration */}
      <TabsContent value="animal">
        <form onSubmit={animalForm.handleSubmit(onSubmitAnimal)} className="space-y-4 pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Espécie *</Label>
              <Controller
                control={animalForm.control}
                name="species"
                render={({ field }) => (
                  <Select value={field.value || undefined} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar espécie" />
                    </SelectTrigger>
                    <SelectContent>
                      {options.species.map((s) => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {animalForm.formState.errors.species && (
                <p className="text-xs text-destructive">{animalForm.formState.errors.species.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Raça</Label>
              <Input placeholder="Ex: Nelore, Boer..." {...animalForm.register("breed")} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Quantidade *</Label>
              <Input type="number" min={1} {...animalForm.register("quantity")} />
              {animalForm.formState.errors.quantity && (
                <p className="text-xs text-destructive">{animalForm.formState.errors.quantity.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Machos</Label>
              <Input type="number" min={0} {...animalForm.register("male_count")} />
            </div>
            <div className="space-y-2">
              <Label>Fêmeas</Label>
              <Input type="number" min={0} {...animalForm.register("female_count")} />
            </div>
            <div className="space-y-2">
              <Label>Crias</Label>
              <Input type="number" min={0} {...animalForm.register("young_count")} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Área de Pastagem</Label>
              <Input type="number" min="0" step="any" placeholder="Hectares, ex.: 5" {...animalForm.register("pasture_area")} />
            </div>
            <div className="space-y-2">
              <Label>Infraestrutura</Label>
              <Input placeholder="Ex: Curral cercado, bebedouro" {...animalForm.register("infrastructure_notes")} />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {isEditing ? "Guardar Alterações" : "Registar Animal"}
          </Button>
        </form>
      </TabsContent>

      {/* Health Registration */}
      <TabsContent value="health">
        <form onSubmit={healthForm.handleSubmit(onSubmitHealth)} className="space-y-4 pt-4">
          {editingHealthId && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5"><Pencil className="h-3.5 w-3.5" /> A alterar um registo de saúde</span>
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1" onClick={() => loadHealth(healthAnimalId, null)}>
                <Plus className="h-3.5 w-3.5" /> Novo registo
              </Button>
            </div>
          )}
          {existingLivestock.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-muted-foreground text-sm">Registe primeiro um animal na aba "Animal" antes de adicionar registos de saúde.</p>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Animal *</Label>
                  <Select value={healthAnimalId || undefined} onValueChange={(v) => loadHealth(v, null)} disabled={!!editingHealthId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar animal" />
                    </SelectTrigger>
                    <SelectContent>
                      {existingLivestock.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.species} {l.breed ? `(${l.breed})` : ""} — {l.quantity} cab.
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {healthForm.formState.errors.livestock_id && (
                    <p className="text-xs text-destructive">{healthForm.formState.errors.livestock_id.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Tipo *</Label>
                  <Select value={healthForm.watch("record_type") || undefined} onValueChange={(v) => healthForm.setValue("record_type", v, { shouldValidate: true })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      {options.health_types.map((t) => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {healthForm.formState.errors.record_type && (
                    <p className="text-xs text-destructive">{healthForm.formState.errors.record_type.message}</p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Descrição *</Label>
                <Input placeholder="Ex: Febre aftosa, Ivermectina..." {...healthForm.register("description")} />
                {healthForm.formState.errors.description && (
                  <p className="text-xs text-destructive">{healthForm.formState.errors.description.message}</p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label>Data *</Label>
                  <Input type="date" {...healthForm.register("date")} />
                </div>
                <div className="space-y-2">
                  <Label>Qtd. Afectada</Label>
                  <Input type="number" min={1} {...healthForm.register("quantity_affected")} />
                </div>
                <div className="space-y-2">
                  <Label>Veterinário</Label>
                  <Input placeholder="Nome" {...healthForm.register("veterinarian")} />
                </div>
                <div className="space-y-2">
                  <Label>Custo (Kz)</Label>
                  <Input type="number" min={0} {...healthForm.register("cost")} />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Notas</Label>
                <Textarea placeholder="Observações adicionais..." {...healthForm.register("notes")} />
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                {editingHealthId ? "Guardar Alterações" : "Registar Saúde"}
              </Button>
            </>
          )}
        </form>

      {/* Registos de saúde já guardados */}
      {healthAnimalId && (
        <div className="space-y-2 pt-4">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Registos de saúde ({healthRecords.length})
          </h4>
          {healthRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum registo de saúde para este animal.</p>
          ) : (
            <div className="border border-border rounded-md divide-y divide-border max-h-56 overflow-y-auto">
              {healthRecords.map((r) => (
                <div key={r.id} className={`p-2.5 text-sm space-y-0.5 ${editingHealthId === r.id ? "bg-accent/50" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{r.record_type}</span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {formatDate(r.date)}
                      <Button type="button" variant="ghost" size="icon" className="h-6 w-6" title="Alterar" onClick={() => loadHealth(healthAnimalId, r)}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" title="Apagar" onClick={() => removeHealth(r)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{r.description}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {r.quantity_affected} animal(is)
                    {r.veterinarian && ` · ${r.veterinarian}`}
                    {r.cost != null && ` · ${formatNumber(r.cost)} Kz`}
                    {r.notes && ` · ${r.notes}`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </TabsContent>

      {/* Production Registration */}
      <TabsContent value="production">
        <form onSubmit={productionForm.handleSubmit(onSubmitProduction)} className="space-y-4 pt-4">
          {editingProductionId && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5"><Pencil className="h-3.5 w-3.5" /> A alterar um registo de produção</span>
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1" onClick={() => loadProduction(productionAnimalId, null)}>
                <Plus className="h-3.5 w-3.5" /> Novo registo
              </Button>
            </div>
          )}
          {existingLivestock.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-muted-foreground text-sm">Registe primeiro um animal na aba "Animal" antes de adicionar produção.</p>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Animal *</Label>
                  <Select value={productionAnimalId || undefined} onValueChange={(v) => loadProduction(v, null)} disabled={!!editingProductionId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar animal" />
                    </SelectTrigger>
                    <SelectContent>
                      {existingLivestock.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.species} {l.breed ? `(${l.breed})` : ""} — {l.quantity} cab.
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {productionForm.formState.errors.livestock_id && (
                    <p className="text-xs text-destructive">{productionForm.formState.errors.livestock_id.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Produto *</Label>
                  <Select value={productionForm.watch("product_type") || undefined} onValueChange={(v) => productionForm.setValue("product_type", v, { shouldValidate: true })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar produto" />
                    </SelectTrigger>
                    <SelectContent>
                      {options.product_types.map((p) => (
                        <SelectItem key={p} value={p}>{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {productionForm.formState.errors.product_type && (
                    <p className="text-xs text-destructive">{productionForm.formState.errors.product_type.message}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label>Quantidade *</Label>
                  <Input type="number" step="0.01" min={0} {...productionForm.register("quantity")} />
                  {productionForm.formState.errors.quantity && (
                    <p className="text-xs text-destructive">{productionForm.formState.errors.quantity.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Unidade *</Label>
                  <UnitSelect
                    value={productionForm.watch("unit") || ""}
                    onChange={(v) => productionForm.setValue("unit", v, { shouldValidate: true })}
                    triggerClassName="h-10"
                  />
                  {productionForm.formState.errors.unit && (
                    <p className="text-xs text-destructive">{productionForm.formState.errors.unit.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Início *</Label>
                  <Input type="date" {...productionForm.register("period_start")} />
                </div>
                <div className="space-y-2">
                  <Label>Fim *</Label>
                  <Input type="date" {...productionForm.register("period_end")} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Receita (Kz)</Label>
                  <Input type="number" min={0} {...productionForm.register("revenue")} />
                </div>
                <div className="space-y-2">
                  <Label>Notas</Label>
                  <Input placeholder="Observações..." {...productionForm.register("notes")} />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                {editingProductionId ? "Guardar Alterações" : "Registar Produção"}
              </Button>
            </>
          )}
        </form>

      {/* Produção já registada */}
      {productionAnimalId && (
        <div className="space-y-2 pt-4">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Produção registada ({productionRecords.length})
          </h4>
          {productionRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma produção registada para este animal.</p>
          ) : (
            <div className="border border-border rounded-md divide-y divide-border max-h-56 overflow-y-auto">
              {productionRecords.map((r) => (
                <div key={r.id} className={`p-2.5 text-sm space-y-0.5 ${editingProductionId === r.id ? "bg-accent/50" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{r.product_type} — {formatNumber(r.quantity)} {r.unit}</span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {formatDate(r.period_start)} a {formatDate(r.period_end)}
                      <Button type="button" variant="ghost" size="icon" className="h-6 w-6" title="Alterar" onClick={() => loadProduction(productionAnimalId, r)}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" title="Apagar" onClick={() => removeProduction(r)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </span>
                  </div>
                  {(r.revenue != null || r.notes) && (
                    <p className="text-[11px] text-muted-foreground">
                      {r.revenue != null && `Receita: ${formatNumber(r.revenue)} Kz`}
                      {r.revenue != null && r.notes && " · "}
                      {r.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </TabsContent>
    </Tabs>
  );
}
