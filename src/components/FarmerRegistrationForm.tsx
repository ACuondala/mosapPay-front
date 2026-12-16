import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Camera, Fingerprint, User, X, ChevronRight, ChevronLeft, Check, WifiOff, Wifi, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
} from "@/components/ui/dialog";
import FingerprintCapture from "@/components/FingerprintCapture";
import EcaCombobox from "@/components/EcaCombobox";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { saveFarmerOffline } from "@/lib/offlineDb";
import { useToast } from "@/hooks/use-toast";
import { farmerCodeFromPhone, farmerMaxBirthDate, farmerSchema } from "@/lib/formValidation";
import { compressImage } from "@/lib/imageCompression";
import { classifyError } from "@/lib/errorHandling";
import { getFieldErrors } from "@/integrations/api/client";
import { farmersApi, type ApiFarmer, type FarmerMediaSlot, type FarmerPayload } from "@/integrations/api/farmers";
import { useCreateFarmer, useMunicipalityOptions, usePatecOptions, useProvinceOptions, useUpdateFarmer } from "@/hooks/useFarmers";
import { useFarmerMediaUrl } from "@/hooks/useFarmerMediaUrl";
import { useQueryClient } from "@tanstack/react-query";

type MediaSlot = { label: string; key: string; slot: FarmerMediaSlot; existing: (f: ApiFarmer) => string | null };

const photoSlots: MediaSlot[] = [
  { label: "Foto Frontal", key: "frontal", slot: "photo_frontal", existing: (f) => f.photos.frontal },
  { label: "Perfil Esquerdo", key: "perfilEsq", slot: "photo_profile_left", existing: (f) => f.photos.profile_left },
  { label: "Perfil Direito", key: "perfilDir", slot: "photo_profile_right", existing: (f) => f.photos.profile_right },
];

const biometricSlots: MediaSlot[] = [
  { label: "Polegar Direito", key: "polegarDir", slot: "biometric_thumb_right", existing: (f) => f.biometrics.thumb_right },
  { label: "Indicador Direito", key: "indicadorDir", slot: "biometric_index_right", existing: (f) => f.biometrics.index_right },
  { label: "Polegar Esquerdo", key: "polegarEsq", slot: "biometric_thumb_left", existing: (f) => f.biometrics.thumb_left },
  { label: "Indicador Esquerdo", key: "indicadorEsq", slot: "biometric_index_left", existing: (f) => f.biometrics.index_left },
];

const steps = [
  { id: 1, title: "Dados Pessoais", icon: User },
  { id: 2, title: "Fotografias", icon: Camera },
  { id: 3, title: "Biometria", icon: Fingerprint },
];

const emptyForm = {
  nome: "", bi: "", dataNascimento: "", genero: "",
  telefone: "", provincia: "", municipio: "", escolaCampo: "", patec: "",
};

type FormData = typeof emptyForm;

/** Campo do formulário de cada campo da API, para mostrar os erros 422 no sítio certo. */
const API_FIELD_TO_FORM: Record<string, keyof FormData> = {
  full_name: "nome",
  bi: "bi",
  birth_date: "dataNascimento",
  gender: "genero",
  phone: "telefone",
  municipality_id: "municipio",
  eca_id: "escolaCampo",
  patec_id: "patec",
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Agricultor a editar (FarmerResource); sem ele, regista um novo. */
  editData?: ApiFarmer | null;
};

/** Imagem já gravada na API: lida com o token. */
const StoredPhoto = ({ url, alt }: { url: string; alt: string }) => {
  const src = useFarmerMediaUrl(url);
  return src
    ? <img src={src} alt={alt} className="w-full h-full object-cover" />
    : <div className="w-full h-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
};

const StoredFingerprint = ({ url, ...props }: { url: string } & Omit<React.ComponentProps<typeof FingerprintCapture>, "captured">) => {
  const src = useFarmerMediaUrl(url);
  return <FingerprintCapture {...props} captured={src ?? undefined} />;
};

const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="text-[11px] text-destructive">{message}</p> : null;

const FarmerRegistrationForm = ({ open, onOpenChange, editData }: Props) => {
  const isEditing = !!editData;
  const [step, setStep] = useState(1);
  /** Imagens novas (data URLs), por chave do slot. */
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [biometrics, setBiometrics] = useState<Record<string, string>>({});
  /** Imagens gravadas que o utilizador retirou (a apagar ao guardar). */
  const [removedMedia, setRemovedMedia] = useState<Set<FarmerMediaSlot>>(new Set());
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeUploadRef = useRef<string | null>(null);
  const isOnline = useOnlineStatus();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createFarmer = useCreateFarmer();
  const updateFarmer = useUpdateFarmer();

  const { data: provinceOptions = [] } = useProvinceOptions();
  const { data: municipalityOptions = [] } = useMunicipalityOptions(formData.provincia || undefined);
  const { data: patecs = [] } = usePatecOptions(true);

  // ECAs da província, e do município escolhido quando a ECA já tem município.
  // Sem município escolhido, o município aparece ao lado para distinguir nomes iguais.
  const schoolOptions = useMemo(() => {
    const ecas = provinceOptions.find((p) => p.id === formData.provincia)?.ecas ?? [];
    const municipalityName = new Map(municipalityOptions.map((m) => [m.id, m.name]));
    return ecas
      .filter((e) => !formData.municipio || !e.municipality_id || e.municipality_id === formData.municipio)
      .map((e) => ({
        id: e.id,
        name: e.name,
        hint: !formData.municipio && e.municipality_id ? municipalityName.get(e.municipality_id) : undefined,
      }));
  }, [provinceOptions, municipalityOptions, formData.provincia, formData.municipio]);

  const reset = () => {
    setStep(1);
    setPhotos({});
    setBiometrics({});
    setRemovedMedia(new Set());
    setErrors({});
    setFormData(emptyForm);
  };

  useEffect(() => {
    if (!open) return;
    reset();
    if (editData) {
      setFormData({
        nome: editData.full_name,
        bi: editData.bi ?? "",
        dataNascimento: editData.birth_date ?? "",
        genero: editData.gender ?? "",
        telefone: editData.phone ?? "",
        provincia: editData.municipality?.province_id ?? "",
        municipio: editData.municipality?.id ?? "",
        escolaCampo: editData.eca?.id ?? "",
        patec: editData.patec?.id ?? "",
      });
    }
    // Só ao abrir ou ao mudar de agricultor: um refetch do mesmo agricultor não
    // pode apagar o que se está a escrever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editData?.id, open]);

  const existingMedia = (slot: MediaSlot): string | null =>
    editData && !removedMedia.has(slot.slot) ? slot.existing(editData) : null;

  const handlePhotoUpload = (key: string) => {
    activeUploadRef.current = key;
    fileInputRef.current?.click();
  };

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const currentUpload = activeUploadRef.current;
    if (file && currentUpload) {
      try {
        const compressed = await compressImage(file, 1024, 0.7);
        setPhotos((prev) => ({ ...prev, [currentUpload]: compressed }));
      } catch {
        const reader = new FileReader();
        reader.onloadend = () => {
          setPhotos((prev) => ({ ...prev, [currentUpload]: reader.result as string }));
        };
        reader.readAsDataURL(file);
      }
    }
    e.target.value = "";
  }, []);

  const removeMedia = (slot: MediaSlot, setter: typeof setPhotos) => {
    setter((prev) => { const n = { ...prev }; delete n[slot.key]; return n; });
    if (editData && slot.existing(editData)) setRemovedMedia((prev) => new Set(prev).add(slot.slot));
  };

  const updateField = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const payload = (): FarmerPayload => ({
    full_name: formData.nome,
    bi: formData.bi || null,
    birth_date: formData.dataNascimento || null,
    gender: (formData.genero || null) as FarmerPayload["gender"],
    phone: formData.telefone || null,
    municipality_id: formData.municipio,
    eca_id: formData.escolaCampo || null,
    patec_id: formData.patec || null,
  });

  /** Envia as imagens novas e apaga as retiradas. Devolve os slots que falharam. */
  const syncMedia = async (farmerId: string): Promise<string[]> => {
    const failed: string[] = [];
    const uploads = [...photoSlots.map((s) => [s, photos[s.key]] as const), ...biometricSlots.map((s) => [s, biometrics[s.key]] as const)];

    for (const [slot, dataUrl] of uploads) {
      try {
        if (dataUrl) await farmersApi.uploadMedia(farmerId, slot.slot, dataUrl);
        else if (removedMedia.has(slot.slot)) await farmersApi.deleteMedia(farmerId, slot.slot);
      } catch {
        failed.push(slot.label);
      }
    }
    return failed;
  };

  const handleSubmit = async () => {
    const validation = farmerSchema.safeParse(formData);
    if (!validation.success) {
      const fieldErrors: Partial<Record<keyof FormData, string>> = {};
      for (const issue of validation.error.issues) {
        fieldErrors[issue.path[0] as keyof FormData] ??= issue.message;
      }
      setErrors(fieldErrors);
      setStep(1);
      toast({ title: "Dados incompletos", description: validation.error.issues[0].message, variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      if (!isOnline && !isEditing) {
        // Offline: guarda localmente com o código já definido; sincroniza depois.
        const code = farmerCodeFromPhone(formData.telefone) ?? `AGR-${Date.now().toString(36).toUpperCase()}`;
        await saveFarmerOffline({
          id: code,
          timestamp: Date.now(),
          synced: false,
          payload: { ...payload(), code },
          photos,
          biometrics,
        });
        toast({
          title: "Guardado offline",
          description: `${formData.nome} será sincronizado automaticamente quando houver ligação à internet.`,
        });
      } else {
        const farmer = isEditing
          ? await updateFarmer.mutateAsync({ id: editData!.id, payload: payload() })
          : await createFarmer.mutateAsync(payload());

        const failed = await syncMedia(farmer.id);
        queryClient.invalidateQueries({ queryKey: ["farmers"] });

        toast({
          title: isEditing ? "Agricultor actualizado" : "Agricultor registado",
          description: failed.length
            ? `${formData.nome} foi guardado, mas não foi possível enviar: ${failed.join(", ")}. Tente de novo ao editar.`
            : `${formData.nome} foi ${isEditing ? "actualizado" : "registado"} com sucesso (${farmer.code}).`,
          variant: failed.length ? "destructive" : undefined,
        });
      }

      window.dispatchEvent(new Event("mosap3-saved"));
      onOpenChange(false);
      reset();
    } catch (err: unknown) {
      const apiErrors = getFieldErrors(err);
      if (Object.keys(apiErrors).length > 0) {
        const fieldErrors: Partial<Record<keyof FormData, string>> = {};
        for (const [field, message] of Object.entries(apiErrors)) {
          const formField = API_FIELD_TO_FORM[field];
          if (formField) fieldErrors[formField] ??= message;
        }
        setErrors(fieldErrors);
        setStep(1);
        toast({ title: "Verifique os dados", description: Object.values(apiErrors)[0], variant: "destructive" });
        return;
      }

      const classified = classifyError(err);
      let actionHint = "";
      if (classified.category === "network" && !isEditing) {
        actionHint = " Os dados podem ser guardados offline — desactive o Wi-Fi e tente novamente.";
      } else if (classified.category === "auth") {
        actionHint = " A sua sessão pode ter expirado. Faça logout e entre novamente.";
      }
      toast({ title: classified.title, description: classified.description + actionHint, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="font-heading text-lg">
              {isEditing ? `Editar Agricultor — ${editData!.code}` : "Registar Agricultor"}
            </DialogTitle>
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${
              isOnline ? "bg-primary/10 text-primary" : "bg-warning/15 text-orange-600"
            }`}>
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-2">
          {steps.map((s, i) => (
            <div key={s.id} className="flex items-center gap-2 flex-1">
              <button
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium w-full transition-colors ${
                  step === s.id
                    ? "bg-primary text-primary-foreground"
                    : step > s.id
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {step > s.id ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                <span className="truncate">{s.title}</span>
              </button>
              {i < steps.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
            </div>
          ))}
        </div>

        {/* Step 1: Dados Pessoais */}
        {step === 1 && (
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nome Completo *</Label>
                <Input placeholder="Nome do agricultor" value={formData.nome} onChange={(e) => updateField("nome", e.target.value)} aria-invalid={!!errors.nome} />
                <FieldError message={errors.nome} />
              </div>
              <div className="space-y-2">
                <Label>Nº BI</Label>
                <Input placeholder="000000000LA000" value={formData.bi} onChange={(e) => updateField("bi", e.target.value)} aria-invalid={!!errors.bi} />
                <FieldError message={errors.bi} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Data de Nascimento</Label>
                <Input type="date" max={farmerMaxBirthDate()} value={formData.dataNascimento} onChange={(e) => updateField("dataNascimento", e.target.value)} aria-invalid={!!errors.dataNascimento} />
                <FieldError message={errors.dataNascimento} />
              </div>
              <div className="space-y-2">
                <Label>Género</Label>
                <Select value={formData.genero} onValueChange={(v) => updateField("genero", v)}>
                  <SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="M">Masculino</SelectItem>
                    <SelectItem value="F">Feminino</SelectItem>
                  </SelectContent>
                </Select>
                <FieldError message={errors.genero} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Telefone</Label>
                <Input placeholder="9XX XXX XXX" value={formData.telefone} onChange={(e) => updateField("telefone", e.target.value)} aria-invalid={!!errors.telefone} />
                <FieldError message={errors.telefone} />
              </div>
              <div className="space-y-2">
                <Label>Província *</Label>
                <Select
                  value={formData.provincia}
                  onValueChange={(v) => {
                    updateField("provincia", v);
                    updateField("municipio", "");
                    updateField("escolaCampo", "");
                  }}
                >
                  <SelectTrigger aria-invalid={!!errors.provincia}><SelectValue placeholder="Selecionar" /></SelectTrigger>
                  <SelectContent>
                    {provinceOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.provincia} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Município *</Label>
                <Select
                  value={formData.municipio}
                  onValueChange={(v) => { updateField("municipio", v); updateField("escolaCampo", ""); }}
                  disabled={!formData.provincia}
                >
                  <SelectTrigger aria-invalid={!!errors.municipio}>
                    <SelectValue placeholder={!formData.provincia ? "Selecione a província primeiro" : municipalityOptions.length === 0 ? "Sem municípios registados" : "Selecionar município"} />
                  </SelectTrigger>
                  <SelectContent>
                    {municipalityOptions.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.municipio} />
              </div>
              <div className="space-y-2">
                <Label>Escola de Campo</Label>
                <EcaCombobox
                  value={formData.escolaCampo}
                  onChange={(id) => updateField("escolaCampo", id)}
                  options={schoolOptions}
                  disabled={!formData.provincia}
                  disabledPlaceholder="Selecione a província primeiro"
                  invalid={!!errors.escolaCampo}
                />
                <FieldError message={errors.escolaCampo} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>PATEC <span className="text-destructive">*</span></Label>
                <Select value={formData.patec} onValueChange={(v) => updateField("patec", v)}>
                  <SelectTrigger aria-invalid={!!errors.patec}>
                    <SelectValue placeholder={patecs.length === 0 ? "Sem PATECs ativos" : "Selecionar PATEC"} />
                  </SelectTrigger>
                  <SelectContent>
                    {patecs.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.code} — {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.patec} />
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Fotografias */}
        {step === 2 && (
          <div className="py-2 space-y-4">
            <p className="text-sm text-muted-foreground">
              Capture as fotografias do produtor usando a câmara do dispositivo.
            </p>
            <div className="grid grid-cols-3 gap-4">
              {photoSlots.map((slot) => {
                const stored = existingMedia(slot);
                const hasImage = !!photos[slot.key] || !!stored;
                return (
                  <div key={slot.key} className="space-y-2">
                    <Label className="text-xs">{slot.label}</Label>
                    {hasImage ? (
                      <div className="relative aspect-[3/4] rounded-lg overflow-hidden border border-border bg-muted">
                        {photos[slot.key]
                          ? <img src={photos[slot.key]} alt={slot.label} className="w-full h-full object-cover" />
                          : <StoredPhoto url={stored!} alt={slot.label} />}
                        <button
                          onClick={() => removeMedia(slot, setPhotos)}
                          className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1"
                          aria-label={`Retirar ${slot.label}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handlePhotoUpload(slot.key)}
                        className="aspect-[3/4] w-full rounded-lg border-2 border-dashed border-border bg-muted/50 flex flex-col items-center justify-center gap-2 hover:bg-muted active:scale-[0.97] transition-all"
                      >
                        <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                          <Camera className="h-6 w-6 text-primary" />
                        </div>
                        <span className="text-xs text-muted-foreground font-medium">Capturar</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: Biometria */}
        {step === 3 && (
          <div className="py-2 space-y-4">
            <p className="text-sm text-muted-foreground">
              Pressione o dedo do produtor no ecrã do tablet para capturar a impressão digital.
            </p>
            <div className="grid grid-cols-2 gap-4">
              {biometricSlots.map((slot) => {
                const stored = existingMedia(slot);
                const props = {
                  label: slot.label,
                  onCapture: (data: string) => setBiometrics((prev) => ({ ...prev, [slot.key]: data })),
                  onRemove: () => removeMedia(slot, setBiometrics),
                };
                return !biometrics[slot.key] && stored
                  ? <StoredFingerprint key={slot.key} url={stored} {...props} />
                  : <FingerprintCapture key={slot.key} captured={biometrics[slot.key]} {...props} />;
              })}
            </div>
            <div className="rounded-lg bg-muted/50 border border-border p-3 text-xs text-muted-foreground flex items-start gap-2">
              <Fingerprint className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>
                Peça ao produtor para pressionar firmemente o dedo indicado no ecrã e mover lentamente até a barra de progresso completar.
              </span>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between pt-2 border-t border-border">
          <Button
            variant="outline"
            onClick={() => setStep(step - 1)}
            disabled={step === 1 || saving}
            className="gap-1"
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </Button>
          <div className="flex items-center gap-2">
            {!isOnline && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <WifiOff className="h-3 w-3" />
                {isEditing ? "Sem ligação: a edição exige internet" : "Guardará offline"}
              </span>
            )}
            {step < 3 ? (
              <Button onClick={() => setStep(step + 1)} className="gap-1">
                Próximo
                <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={saving || (!isOnline && isEditing)} className="gap-1">
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {saving ? "A guardar…" : isEditing ? "Guardar Alterações" : "Registar Agricultor"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FarmerRegistrationForm;
