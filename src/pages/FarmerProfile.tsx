import { useParams, Link, useNavigate } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, User, MapPin, Phone, CreditCard, Wheat, ShoppingCart, Gift, Calendar, FileText, Users, Sprout, Sun, Droplets, CheckCircle2, Camera, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Clock, Printer, Beef, Plus, Fingerprint, Package, FolderOpen, Trash2, RotateCcw, Edit, Scale, ArrowUpRight, ArrowDownRight, Loader2 } from "lucide-react";
import FarmerRegistrationForm from "@/components/FarmerRegistrationForm";
import InlineEditableField from "@/components/InlineEditableField";
import { useProvinceMunicipalities } from "@/hooks/useProvinceMunicipalities";
import { useFarmerFromDb } from "@/hooks/useFarmerFromDb";
import { useFarmerProfile } from "@/hooks/useFarmerProfile";
import { farmerProfileApi, type ProfileDependent, type ProfileLivestock, type ProfileParcel, type ProfileProduction } from "@/integrations/api/farmerProfile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import LivestockRegistrationForm from "@/components/LivestockRegistrationForm";
import ParcelRegistrationForm from "@/components/ParcelRegistrationForm";
import ProductionRegistrationForm from "@/components/ProductionRegistrationForm";
import DependentRegistrationForm from "@/components/DependentRegistrationForm";
import FarmerDocuments from "@/components/FarmerDocuments";
import FarmerBalanceHistory from "@/components/FarmerBalanceHistory";
import FarmerFinancialMovements from "@/components/FarmerFinancialMovements";
import FarmerCardTab from "@/components/cartao/FarmerCardTab";
import FarmerBiometricStatus from "@/components/device/FarmerBiometricStatus";
import { useAuth } from "@/hooks/useAuth";
import { usePatecOptions } from "@/hooks/useFarmers";
import { farmersApi, type FarmerMediaSlot, type FarmerPayload } from "@/integrations/api/farmers";
import { getErrorMessage } from "@/integrations/api/client";
import { compressImage } from "@/lib/imageCompression";

const phaseIcons: Record<string, typeof Sprout> = {
  "Preparação": Sprout,
  "Sementeira": Sprout,
  "Crescimento": Sun,
  "Floração": Droplets,
  "Colheita": Wheat,
  "Pós-Colheita": CheckCircle2,
};

const phaseColors: Record<string, string> = {
  "Preparação": "bg-muted text-muted-foreground",
  "Sementeira": "bg-info/10 text-info",
  "Crescimento": "bg-success/10 text-success",
  "Floração": "bg-warning/10 text-warning",
  "Colheita": "bg-secondary/20 text-secondary-foreground",
  "Pós-Colheita": "bg-accent text-accent-foreground",
};

const ReadOnlyField = ({ label, value }: { label: string; value?: string | null }) => (
  <div className="space-y-1">
    <p className="text-[10px] md:text-xs text-muted-foreground font-medium">{label}</p>
    <p className="text-xs md:text-sm font-medium truncate">{value || "—"}</p>
  </div>
);

const FarmerProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { farmerInfo, farmer: farmerRaw, apiFarmer, loading: dbLoading, refetch: refetchFarmer } = useFarmerFromDb(id);
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission("farmers.update");
  const canDelete = hasPermission("farmers.delete");
  const { data: patecChoices = [] } = usePatecOptions(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [expandedProduction, setExpandedProduction] = useState<string | null>(null);
  const [zoomedImageIndex, setZoomedImageIndex] = useState<number | null>(null);
  const [parcelDialogOpen, setParcelDialogOpen] = useState(false);
  const [productionDialogOpen, setProductionDialogOpen] = useState(false);
  const [editingParcel, setEditingParcel] = useState<ProfileParcel | null>(null);
  const [editingAnimal, setEditingAnimal] = useState<ProfileLivestock | null>(null);
  const [editingProduction, setEditingProduction] = useState<ProfileProduction | null>(null);
  const [dependentDialogOpen, setDependentDialogOpen] = useState(false);
  const [editingDependent, setEditingDependent] = useState<ProfileDependent | null>(null);
  const [uploadingPhotoSlot, setUploadingPhotoSlot] = useState<string | null>(null);
  const pendingPhotoSlotRef = useRef<string | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement>(null);
  // Tudo o que a página mostra vem calculado da API (/farmers/{id}/profile).
  const { profile, loading: profileLoading, refetch: refetchProfile } = useFarmerProfile(apiFarmer?.id);
  const parcels = profile?.parcels ?? [];
  const production = profile?.productions ?? [];
  const livestock = profile?.livestock.items ?? [];
  const dependents = profile?.dependents ?? [];
  const allPhases = profile?.options.production_phases ?? [];
  // Os registos (parcelas, produção...) não mudam o agricultor: basta o perfil.
  const refreshAll = refetchProfile;

  // Province/municipality options for inline editing
  const { provinces: allProvinces } = useProvinceMunicipalities(undefined);

  const farmer = farmerInfo;

  // Build list of all zoomable images for navigation
  const allImages: { src: string; label: string }[] = [];
  if (farmer) {
    if (farmer.photos?.frontal) allImages.push({ src: farmer.photos.frontal, label: "Frontal" });
    if (farmer.photos?.perfilEsq) allImages.push({ src: farmer.photos.perfilEsq, label: "Perfil Esq." });
    if (farmer.photos?.perfilDir) allImages.push({ src: farmer.photos.perfilDir, label: "Perfil Dir." });
    production.forEach((p) => {
      p.phases.forEach((phase) => {
        phase.photos?.forEach((photo: string, pi: number) => {
          allImages.push({ src: photo, label: `${p.culture} – ${phase.phase} foto ${pi + 1}` });
        });
      });
    });
  }

  const zoomedImage = zoomedImageIndex !== null ? allImages[zoomedImageIndex] : null;
  const setZoomedImage = (img: { src: string; label: string }) => {
    const idx = allImages.findIndex((i) => i.src === img.src && i.label === img.label);
    setZoomedImageIndex(idx >= 0 ? idx : null);
  };
  const navigateImage = (dir: 1 | -1) => {
    if (zoomedImageIndex === null) return;
    const next = (zoomedImageIndex + dir + allImages.length) % allImages.length;
    setZoomedImageIndex(next);
  };

  if (dbLoading || (apiFarmer && profileLoading)) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-muted animate-pulse rounded" />
        <div className="h-48 bg-muted animate-pulse rounded-lg" />
      </div>
    );
  }

  if (!farmer) {
    return (
      <div className="space-y-6">
        <Link to="/agricultores">
          <Button variant="ghost" className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar</Button>
        </Link>
        <Card className="p-12 text-center">
          <User className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="font-heading font-semibold text-lg">Produtor não encontrado</h2>
          <p className="text-muted-foreground text-sm mt-1">O produtor com ID {id} não foi encontrado.</p>
        </Card>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-6">
        <Link to="/agricultores">
          <Button variant="ghost" className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar</Button>
        </Link>
        <Card className="p-12 text-center">
          <User className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="font-heading font-semibold text-lg">Não foi possível carregar o perfil</h2>
          <Button variant="outline" className="mt-4" onClick={refetchProfile}>Tentar de novo</Button>
        </Card>
      </div>
    );
  }

  /** Edição rápida de um campo; o estado "Removido" é a remoção (soft delete). */
  const updateFarmerField = async (field: keyof FarmerPayload | "status", value: string) => {
    try {
      if (field === "status" && value === "Removido") {
        await farmersApi.remove(apiFarmer!.id);
      } else {
        if (field === "status" && apiFarmer!.is_removed) await farmersApi.restore(apiFarmer!.id);
        await farmersApi.update(apiFarmer!.id, { [field]: value || null });
      }
      toast.success("Campo atualizado");
      refetchFarmer();
    } catch (err) {
      toast.error("Erro ao guardar: " + getErrorMessage(err));
      throw err;
    }
  };

  const PHOTO_SLOT_BY_KEY: Record<string, FarmerMediaSlot> = {
    frontal: "photo_frontal",
    perfilEsq: "photo_profile_left",
    perfilDir: "photo_profile_right",
  };

  const openPhotoPicker = (slotKey: string) => {
    pendingPhotoSlotRef.current = slotKey;
    photoFileInputRef.current?.click();
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const slotKey = pendingPhotoSlotRef.current;
    e.target.value = "";
    if (!file || !slotKey || !apiFarmer) return;

    setUploadingPhotoSlot(slotKey);
    try {
      let dataUrl: string;
      try {
        dataUrl = await compressImage(file, 1024, 0.7);
      } catch {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }
      await farmersApi.uploadMedia(apiFarmer.id, PHOTO_SLOT_BY_KEY[slotKey], dataUrl);
      toast.success("Fotografia atualizada");
      refetchFarmer();
    } catch (err) {
      toast.error("Erro ao carregar fotografia: " + getErrorMessage(err));
    } finally {
      setUploadingPhotoSlot(null);
      pendingPhotoSlotRef.current = null;
    }
  };

  const canEditDependents = canUpdate && !apiFarmer?.is_removed;
  const removeDependent = async (d: ProfileDependent) => {
    if (!window.confirm(`Apagar o dependente ${d.name}?`)) return;
    try {
      await farmerProfileApi.deleteDependent(d.id);
      toast.success("Dependente apagado");
      refreshAll();
    } catch (err) {
      toast.error("Erro ao apagar: " + getErrorMessage(err));
    }
  };

  const genderOptions = [{ value: "M", label: "Masculino" }, { value: "F", label: "Feminino" }];
  const patecOptions = patecChoices.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }));


  return (
    <div className="space-y-4 md:space-y-6">
      {/* Back + Header */}
      <div className="flex items-center gap-2 md:gap-4">
        <Link to="/agricultores">
          <Button variant="ghost" size="icon" className="h-8 w-8 md:h-10 md:w-10"><ArrowLeft className="h-4 w-4 md:h-5 md:w-5" /></Button>
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="page-title text-lg md:text-2xl truncate">{farmer.name}</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5 truncate">{farmer.id} · {farmer.registeredAt}</p>
        </div>
        <Link to={`/agricultores/${farmer.id}/ficha`}>
          <Button variant="outline" size="sm" className="gap-1.5 hidden sm:flex"><Printer className="h-4 w-4" />Ficha</Button>
          <Button variant="outline" size="icon" className="h-8 w-8 sm:hidden"><Printer className="h-4 w-4" /></Button>
        </Link>
        {canUpdate && !apiFarmer?.is_removed && (
          <>
            <Button variant="outline" size="sm" className="gap-1.5 hidden sm:flex" onClick={() => setEditDialogOpen(true)}>
              <Edit className="h-4 w-4" />Editar
            </Button>
            <Button variant="outline" size="icon" className="h-8 w-8 sm:hidden" onClick={() => setEditDialogOpen(true)}>
              <Edit className="h-4 w-4" />
            </Button>
          </>
        )}
        <FarmerRegistrationForm
          open={editDialogOpen}
          onOpenChange={(open) => { setEditDialogOpen(open); if (!open) refetchFarmer(); }}
          editData={apiFarmer}
        />
        {!canDelete ? null : apiFarmer?.is_removed ? (
          <Button variant="outline" size="icon" className="h-8 w-8 text-success hover:text-success" onClick={async () => {
            try {
              await farmersApi.restore(apiFarmer.id);
              toast.success(`${farmer.name} foi restaurado`);
              refetchFarmer();
            } catch (err) { toast.error("Erro ao restaurar: " + getErrorMessage(err)); }
          }} title="Restaurar agricultor">
            <RotateCcw className="h-4 w-4" />
          </Button>
        ) : (
          <Button variant="outline" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteDialogOpen(true)} title="Remover agricultor">
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
        <Select
          value={farmer.status}
          onValueChange={(v) => updateFarmerField("status", v)}
        >
          <SelectTrigger
            className={`h-auto w-auto border-0 gap-1 px-2.5 py-0.5 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:opacity-60 text-[10px] md:text-xs ${
              farmer.status === "Ativo" ? "badge-active" :
              farmer.status === "Validado" || farmer.status === "Aprovado" ? "badge-info" :
              farmer.status === "Pendente" ? "badge-pending" : "badge-suspended"
            }`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["Ativo", "Pendente", "Aprovado", "Validado", "Suspenso", "Removido"].map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Profile Summary Card */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="p-4 md:p-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 md:gap-6">
            {farmer.photos?.frontal ? (
              <img src={farmer.photos.frontal} alt={farmer.name} className="h-16 w-16 md:h-20 md:w-20 rounded-2xl object-cover flex-shrink-0 border border-border cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" onClick={() => setZoomedImage({ src: farmer.photos!.frontal, label: farmer.name })} />
            ) : (
              <div className="h-16 w-16 md:h-20 md:w-20 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                <User className="h-8 w-8 md:h-10 md:w-10 text-primary" />
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 md:gap-x-8 gap-y-3 md:gap-y-4 flex-1 w-full">
              <InlineEditableField label="Nome Completo" value={farmer.name} onSave={(v) => updateFarmerField("full_name", v)} />
              <InlineEditableField label="Nº BI" value={farmerRaw?.bi || ""} onSave={(v) => updateFarmerField("bi", v)} mono />
              <InlineEditableField label="Telefone" value={farmerRaw?.phone || ""} onSave={(v) => updateFarmerField("phone", v)} />
              <InlineEditableField label="Género" value={farmerRaw?.gender || ""} onSave={(v) => updateFarmerField("gender", v)} type="select" options={genderOptions} />
              <InlineEditableField label="Data Nascimento" value={farmerRaw?.birth_date ? farmerRaw.birth_date.slice(0, 10) : ""} onSave={(v) => updateFarmerField("birth_date", v)} type="date" />
              {/* Província, município e escola mudam em conjunto, no formulário "Editar". */}
              <ReadOnlyField label="Província" value={farmerRaw?.province} />
              <ReadOnlyField label="Município" value={farmerRaw?.municipality} />
              <ReadOnlyField label="Escola de Campo" value={farmerRaw?.school} />
              <InlineEditableField label="Pacote Tecnológico" value={apiFarmer?.patec?.id ?? ""} displayValue={apiFarmer?.patec ? `${apiFarmer.patec.code} — ${apiFarmer.patec.name}` : null} onSave={(v) => updateFarmerField("patec_id", v)} type="select" options={patecOptions} />
            </div>
          </div>

          {/* Photos & Biometrics row — Fotografias fica sempre visível (mesmo
              sem nenhuma foto ainda) porque os slots vazios agora servem
              para adicionar a primeira foto, não só para mostrar as já
              existentes. */}
          <div className="mt-5 pt-5 border-t border-border">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5" /> Fotografias
                </h3>
                <div className="flex gap-3">
                  {[
                    { key: "frontal", label: "Frontal" },
                    { key: "perfilEsq", label: "Perfil Esq." },
                    { key: "perfilDir", label: "Perfil Dir." },
                  ].map((slot) => (
                    <div key={slot.key} className="text-center">
                      <div className="relative group h-20 w-16">
                        {farmer.photos?.[slot.key] ? (
                          <img src={farmer.photos[slot.key]} alt={slot.label} className="h-20 w-16 rounded-lg object-cover border border-border cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" onClick={() => setZoomedImage({ src: farmer.photos![slot.key], label: slot.label })} />
                        ) : (
                          <button
                            type="button"
                            className="h-20 w-16 rounded-lg border-2 border-dashed border-border bg-muted/30 flex items-center justify-center hover:border-primary/50 hover:bg-primary/5 transition-colors"
                            onClick={() => openPhotoPicker(slot.key)}
                            title={`Adicionar foto — ${slot.label}`}
                          >
                            <Camera className="h-4 w-4 text-muted-foreground/40" />
                          </button>
                        )}
                        {farmer.photos?.[slot.key] && (
                          <button
                            type="button"
                            className="absolute -bottom-1.5 -right-1.5 h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                            onClick={(e) => { e.stopPropagation(); openPhotoPicker(slot.key); }}
                            title={`Alterar foto — ${slot.label}`}
                          >
                            <Edit className="h-3 w-3" />
                          </button>
                        )}
                        {uploadingPhotoSlot === slot.key && (
                          <div className="absolute inset-0 rounded-lg bg-background/70 flex items-center justify-center">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-1">{slot.label}</p>
                    </div>
                  ))}
                </div>
                <input
                  ref={photoFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoFileChange}
                />
              </div>

              {farmer.biometrics && (
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Fingerprint className="h-3.5 w-3.5" /> Biometria
                  </h3>
                  <div className="flex gap-3">
                    {[
                      { key: "polegarDir", label: "Polegar Dir." },
                      { key: "indicadorDir", label: "Indicador Dir." },
                      { key: "polegarEsq", label: "Polegar Esq." },
                      { key: "indicadorEsq", label: "Indicador Esq." },
                    ].map((slot) => (
                      <div key={slot.key} className="text-center">
                        <div className={`h-14 w-14 rounded-lg border flex items-center justify-center ${
                          farmer.biometrics?.[slot.key]
                            ? "bg-primary/10 border-primary/30"
                            : "bg-muted/30 border-dashed border-border"
                        }`}>
                          <Fingerprint className={`h-6 w-6 ${
                            farmer.biometrics?.[slot.key] ? "text-primary" : "text-muted-foreground/30"
                          }`} />
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1">{slot.label}</p>
                        {farmer.biometrics?.[slot.key] && (
                          <p className="text-[9px] text-primary font-medium">✓ Capturada</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

              {/* Linked SDK biometrics (G2010 fingerprint + NFC) */}
              {id && (
                <div className="mt-4 pt-4 border-t border-border">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Fingerprint className="h-3.5 w-3.5" /> Biometria Vinculada (SDK)
                  </h3>
                  <FarmerBiometricStatus farmerCode={id} />
                </div>
              )}
            </div>
        </Card>
      </motion.div>

      {/* Tabs */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
        <Tabs defaultValue="parcelas" className="w-full">
          <TabsList className="w-full justify-start bg-muted/50 p-1 h-auto overflow-x-auto flex-nowrap scrollbar-hide">
            <TabsTrigger value="parcelas" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <MapPin className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Parcelas</span> ({parcels.length})
            </TabsTrigger>
            <TabsTrigger value="producao" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <Wheat className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Produção</span> ({production.length})
            </TabsTrigger>
            <TabsTrigger value="pecuaria" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <Beef className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Pecuária</span> ({profile?.counts.livestock ?? 0})
            </TabsTrigger>
            <TabsTrigger value="financeiro" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <Gift className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Financeiro</span> ({profile?.counts.financial ?? 0})
            </TabsTrigger>
            <TabsTrigger value="dependentes" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <Users className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Dependentes</span> ({dependents.length})
            </TabsTrigger>
            <TabsTrigger value="documentos" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <FolderOpen className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Documentos</span> ({profile?.counts.documents ?? 0})
            </TabsTrigger>
            <TabsTrigger value="patec" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <Package className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">PATEC</span>
            </TabsTrigger>
            <TabsTrigger value="cartao" className="gap-1.5 text-xs md:text-sm data-[state=active]:bg-card whitespace-nowrap">
              <CreditCard className="h-3.5 w-3.5 md:h-4 md:w-4" /> <span className="hidden sm:inline">Cartão ID</span>
            </TabsTrigger>
          </TabsList>

          {/* Parcelas Tab */}
          <TabsContent value="parcelas" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold text-lg">Parcelas</h3>
              <Dialog open={parcelDialogOpen} onOpenChange={setParcelDialogOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Nova Parcela</Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Registar Parcela — {farmer.name}</DialogTitle>
                  </DialogHeader>
                  <ParcelRegistrationForm
                    farmerId={apiFarmer!.id}
                    options={profile.options}
                    onSuccess={() => { setParcelDialogOpen(false); refreshAll(); }}
                  />
                </DialogContent>
              </Dialog>
              <Dialog open={!!editingParcel} onOpenChange={(o) => !o && setEditingParcel(null)}>
                <DialogContent className="sm:max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Editar Parcela — {editingParcel?.parcel_code}</DialogTitle>
                  </DialogHeader>
                  {editingParcel && (
                    <ParcelRegistrationForm
                      farmerId={apiFarmer!.id}
                      options={profile.options}
                      editData={editingParcel}
                      onSuccess={() => { setEditingParcel(null); refreshAll(); }}
                    />
                  )}
                </DialogContent>
              </Dialog>
            </div>
            {/* Mobile: card layout, Desktop: table */}
            <Card className="p-0 overflow-hidden">
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">ID</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Cultura(s)</th>
                      <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Área</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Coordenadas</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Estado</th>
                      <th className="text-right px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {parcels.length === 0 ? (
                      <tr><td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">Nenhuma parcela registada</td></tr>
                    ) : parcels.map((p) => (
                      <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-3 font-mono text-xs text-muted-foreground">{p.parcel_code}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {p.cultures.map((c) => (
                              <span key={c} className="text-xs font-medium px-2 py-1 rounded bg-accent text-accent-foreground">{c}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">{p.area.toLocaleString("pt-AO")} ha<p className="text-[10px] font-normal text-muted-foreground">Livre: {p.remaining_area.toLocaleString("pt-AO")} ha</p></td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{p.lat != null && p.lon != null ? `${p.lat}, ${p.lon}` : "—"}</td>
                        <td className="px-4 py-3"><span className={p.status === "Verificada" ? "badge-active" : p.status === "Rejeitada" ? "badge-suspended" : "badge-pending"}>{p.status}</span></td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingParcel(p)} title="Editar parcela">
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-border">
                {parcels.length === 0 ? (
                  <div className="px-4 py-8 text-center text-muted-foreground text-sm">Nenhuma parcela registada</div>
                ) : parcels.map((p) => (
                  <div key={p.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {p.cultures.map((c) => (
                          <span key={c} className="text-xs font-medium px-2 py-1 rounded bg-accent text-accent-foreground">{c}</span>
                        ))}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <span className={p.status === "Verificada" ? "badge-active" : p.status === "Rejeitada" ? "badge-suspended" : "badge-pending"}>{p.status}</span>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingParcel(p)} title="Editar parcela">
                          <Edit className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground font-mono">{p.parcel_code}</span>
                      <span className="font-semibold">{p.area.toLocaleString("pt-AO")} ha (livre: {p.remaining_area.toLocaleString("pt-AO")})</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground font-mono">{p.lat != null && p.lon != null ? `${p.lat}, ${p.lon}` : "—"}</p>
                  </div>
                ))}
              </div>
            </Card>
          </TabsContent>

          {/* Produção Tab */}
          <TabsContent value="producao" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold text-lg">Produção</h3>
              <Dialog open={productionDialogOpen} onOpenChange={setProductionDialogOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Nova Produção</Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Registar Produção — {farmer.name}</DialogTitle>
                  </DialogHeader>
                  <ProductionRegistrationForm
                    farmerId={apiFarmer!.id}
                    parcels={parcels}
                    options={profile.options}
                    onSuccess={() => { setProductionDialogOpen(false); refreshAll(); }}
                  />
                </DialogContent>
              </Dialog>
              <Dialog open={!!editingProduction} onOpenChange={(o) => !o && setEditingProduction(null)}>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Editar Produção — {editingProduction?.production_code}</DialogTitle>
                  </DialogHeader>
                  {editingProduction && (
                    <ProductionRegistrationForm
                      farmerId={apiFarmer!.id}
                      parcels={parcels}
                      options={profile.options}
                      editData={editingProduction}
                      onSuccess={() => { setEditingProduction(null); refreshAll(); }}
                    />
                  )}
                </DialogContent>
              </Dialog>
            </div>
            {production.length === 0 ? (
              <Card className="p-12 text-center">
                <Wheat className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                <p className="text-muted-foreground">Nenhuma produção registada</p>
              </Card>
            ) : production.map((p) => {
              const isExpanded = expandedProduction === p.id;
              const phaseIndex = p.phase_index;
              const progress = p.progress;

              return (
                <Card key={p.id} className="overflow-hidden">
                   <div className="p-3 md:p-5 cursor-pointer hover:bg-muted/30 transition-colors" onClick={() => setExpandedProduction(isExpanded ? null : p.id)}>
                    <div className="flex items-start md:items-center justify-between gap-2">
                      <div className="flex items-start md:items-center gap-3 md:gap-4 min-w-0">
                        <div className="h-10 w-10 md:h-12 md:w-12 rounded-xl bg-accent flex items-center justify-center flex-shrink-0">
                          <Wheat className="h-5 w-5 md:h-6 md:w-6 text-accent-foreground" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-heading font-semibold text-sm md:text-base">{p.culture}</h3>
                            <Badge variant="outline" className="text-[10px] md:text-xs">{p.area != null ? `${p.area.toLocaleString("pt-AO")} ha` : "—"}</Badge>
                            <span className={`text-[10px] md:text-xs ${p.status === "Colhida" ? "badge-active" : p.status === "Em Crescimento" ? "badge-pending" : "badge-suspended"}`}>{p.status}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 md:gap-4 text-[10px] md:text-xs text-muted-foreground mt-1">
                            <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{p.planted_date || "—"}</span>
                            <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{p.expected_harvest || "—"}</span>
                            <span className="hidden sm:inline">Est: {p.estimated_yield ?? "—"} | Real: {p.actual_yield ?? "—"}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right hidden md:block">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${phaseColors[p.current_phase || ""] || "bg-muted"}`}>
                            {p.current_phase}
                          </span>
                          <p className="text-xs text-muted-foreground mt-1">Técnico: {p.technician || "—"}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 flex-shrink-0"
                          onClick={(e) => { e.stopPropagation(); setEditingProduction(p); }}
                          title="Editar produção"
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        {isExpanded ? <ChevronUp className="h-5 w-5 text-muted-foreground" /> : <ChevronDown className="h-5 w-5 text-muted-foreground" />}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <Progress value={progress} className="h-2 flex-1" />
                      <span className="text-xs text-muted-foreground font-medium">{progress}%</span>
                    </div>

                     <div className="mt-2 flex items-center gap-1 overflow-x-auto">
                      {allPhases.map((phase, i) => {
                        const completed = i <= phaseIndex;
                        const isCurrent = phase === p.current_phase;
                        return (
                          <div key={phase} className="flex-1 min-w-[40px] flex flex-col items-center">
                            <div className={`h-1.5 w-full rounded-full ${completed ? "bg-primary" : "bg-muted"} ${isCurrent ? "ring-1 ring-primary ring-offset-1" : ""}`} />
                            <span className={`text-[8px] md:text-[10px] mt-1 whitespace-nowrap ${isCurrent ? "font-semibold text-primary" : "text-muted-foreground"}`}>{phase}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {isExpanded && p.phases && p.phases.length > 0 && (
                    <div className="border-t border-border">
                      <div className="px-5 py-3 bg-muted/30 flex items-center gap-4 text-sm">
                        <span className="flex items-center gap-1.5"><User className="h-4 w-4 text-primary" /><span className="font-medium">{p.technician}</span></span>
                        <span className="text-muted-foreground">•</span>
                        <span className="text-muted-foreground">{p.eca}</span>
                      </div>
                      <div className="p-5 space-y-0">
                        {p.phases.map((phase, i) => {
                          const PhaseIcon = phaseIcons[phase.phase] || Sprout;
                          const isLast = i === p.phases.length - 1;
                          return (
                            <div key={i} className="flex gap-4">
                              <div className="flex flex-col items-center">
                                <div className={`h-8 w-8 rounded-full flex items-center justify-center flex-shrink-0 ${phaseColors[phase.phase]}`}>
                                  <PhaseIcon className="h-4 w-4" />
                                </div>
                                {!isLast && <div className="w-0.5 flex-1 bg-border min-h-[20px]" />}
                              </div>
                              <div className={`flex-1 ${!isLast ? "pb-5" : "pb-2"}`}>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm">{phase.phase}</span>
                                  <span className="text-xs text-muted-foreground">{phase.phase_date}</span>
                                </div>
                                <p className="text-sm text-muted-foreground mt-1">{phase.notes}</p>
                                {phase.tech_note && (
                                  <div className="mt-1.5 flex items-start gap-1.5 text-xs">
                                    <FileText className="h-3 w-3 text-primary mt-0.5 flex-shrink-0" />
                                    <span className="text-primary font-medium">Nota do técnico: </span>
                                    <span className="text-muted-foreground">{phase.tech_note}</span>
                                  </div>
                                )}
                                {phase.photos && phase.photos.length > 0 && (
                                  <div className="mt-2 flex gap-2 flex-wrap">
                                    {phase.photos.map((photo, pi) => (
                                      <div key={pi} className="relative group cursor-pointer" onClick={() => setZoomedImage({ src: photo, label: `${phase.phase} - foto ${pi + 1}` })}>
                                        <img src={photo} alt={`${phase.phase} - foto ${pi + 1}`} className="h-20 w-28 object-cover rounded-lg border border-border" />
                                        <div className="absolute inset-0 bg-foreground/0 group-hover:bg-foreground/10 rounded-lg transition-colors flex items-center justify-center">
                                          <Camera className="h-4 w-4 text-background opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </TabsContent>

          {/* Pecuária Tab */}
          <TabsContent value="pecuaria" className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold text-lg">Pecuária</h3>
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="sm" className="gap-1.5">
                    <Plus className="h-4 w-4" /> Registar
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Registar Pecuária — {farmer.name}</DialogTitle>
                  </DialogHeader>
                  <LivestockRegistrationForm
                    farmerId={apiFarmer!.id}
                    existingLivestock={livestock}
                    options={profile.options}
                    onSuccess={() => { toast.success("Dados actualizados!"); refreshAll(); }}
                  />
                </DialogContent>
              </Dialog>
              <Dialog open={!!editingAnimal} onOpenChange={(o) => !o && setEditingAnimal(null)}>
                <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Editar Pecuária — {editingAnimal?.species}</DialogTitle>
                  </DialogHeader>
                  {editingAnimal && (
                    <LivestockRegistrationForm
                      farmerId={apiFarmer!.id}
                      existingLivestock={livestock}
                      options={profile.options}
                      editData={editingAnimal}
                      onSuccess={() => { setEditingAnimal(null); refreshAll(); }}
                      onRecordAdded={refreshAll}
                    />
                  )}
                </DialogContent>
              </Dialog>
            </div>
            {livestock.length === 0 ? (
              <Card className="p-12 text-center">
                <Beef className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                <p className="font-medium">Nenhum registo pecuário</p>
                <p className="text-sm text-muted-foreground mt-1">Os dados de pecuária deste produtor serão apresentados aqui.</p>
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Total Animais</p>
                    <p className="text-2xl font-bold">{profile.livestock.totals.quantity}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Espécies</p>
                    <p className="text-2xl font-bold">{profile.livestock.totals.species}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Área Pastagem</p>
                    <p className="text-2xl font-bold">{profile.livestock.totals.pasture_area ? `${profile.livestock.totals.pasture_area.toLocaleString("pt-AO")} ha` : "—"}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Machos / Fêmeas</p>
                    <p className="text-2xl font-bold">{profile.livestock.totals.male} / {profile.livestock.totals.female}</p>
                  </Card>
                </div>
                {livestock.map((animal) => (
                  <Card key={animal.id} className="p-5">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-accent flex items-center justify-center">
                          <Beef className="h-5 w-5 text-accent-foreground" />
                        </div>
                        <div>
                          <h3 className="font-heading font-semibold">{animal.species}</h3>
                          {animal.breed && <p className="text-xs text-muted-foreground">Raça: {animal.breed}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-xs">{animal.quantity} cabeças</Badge>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingAnimal(animal)} title="Editar animal">
                          <Edit className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div><span className="text-xs text-muted-foreground">Machos</span><p className="font-semibold">{animal.male_count}</p></div>
                      <div><span className="text-xs text-muted-foreground">Fêmeas</span><p className="font-semibold">{animal.female_count}</p></div>
                      <div><span className="text-xs text-muted-foreground">Crias</span><p className="font-semibold">{animal.young_count}</p></div>
                      <div><span className="text-xs text-muted-foreground">Infraestrutura</span><p className="font-semibold">{animal.infrastructure_notes || "—"}</p></div>
                    </div>
                  </Card>
                ))}
              </>
            )}
          </TabsContent>

          {/* (Aba "Incentivos" antiga removida — fundida em "Financeiro") */}

          {/* Dependentes Tab */}
          <TabsContent value="dependentes" className="mt-4">
            <Card className="p-0 overflow-hidden">
              <div className="px-6 py-4 border-b border-border flex items-center justify-between">
                <div>
                  <h3 className="font-heading font-semibold text-lg">Agregado Familiar</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Membros do agregado familiar do produtor</p>
                </div>
                <Dialog open={dependentDialogOpen} onOpenChange={setDependentDialogOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="gap-1.5"><Plus className="h-4 w-4" /> Novo Dependente</Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle>Registar Dependente — {farmer.name}</DialogTitle>
                    </DialogHeader>
                    <DependentRegistrationForm
                      farmerId={apiFarmer!.id}
                      options={profile.options}
                      onSuccess={() => { setDependentDialogOpen(false); refreshAll(); }}
                    />
                  </DialogContent>
                </Dialog>
                <Dialog open={!!editingDependent} onOpenChange={(o) => !o && setEditingDependent(null)}>
                  <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle>Editar Dependente — {editingDependent?.name}</DialogTitle>
                    </DialogHeader>
                    {editingDependent && (
                      <DependentRegistrationForm
                        farmerId={apiFarmer!.id}
                        options={profile.options}
                        editData={editingDependent}
                        onSuccess={() => { setEditingDependent(null); refreshAll(); }}
                      />
                    )}
                  </DialogContent>
                </Dialog>
              </div>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="text-left px-6 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Nome</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Parentesco</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Género</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Data Nasc.</th>
                      <th className="text-center px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Idade</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Escolaridade</th>
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Ocupação</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {dependents.length === 0 ? (
                      <tr><td colSpan={8} className="px-6 py-8 text-center text-muted-foreground">Nenhum dependente registado</td></tr>
                    ) : dependents.map((d) => (
                      <tr key={d.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                              <User className="h-4 w-4 text-primary" />
                            </div>
                            <span className="font-medium">{d.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">{d.relationship}</td>
                        <td className="px-4 py-3 text-muted-foreground">{d.gender === "M" ? "Masculino" : d.gender === "F" ? "Feminino" : "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{d.birth_date}</td>
                        <td className="px-4 py-3 text-center font-semibold">{d.age ?? "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{d.education}</td>
                        <td className="px-4 py-3 text-muted-foreground">{d.occupation}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canEditDependents && (
                            <>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingDependent(d)} title="Editar dependente">
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeDependent(d)} title="Apagar dependente">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-border">
                {dependents.length === 0 ? (
                  <div className="px-4 py-8 text-center text-muted-foreground text-sm">Nenhum dependente registado</div>
                ) : dependents.map((d) => (
                  <div key={d.id} className="p-4 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <User className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <span className="font-medium text-sm">{d.name}</span>
                      <Badge variant="outline" className="text-[10px] ml-auto">{d.relationship}</Badge>
                      {canEditDependents && (
                        <>
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingDependent(d)} title="Editar dependente">
                            <Edit className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removeDependent(d)} title="Apagar dependente">
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                      <span>{d.gender === "M" ? "Masculino" : d.gender === "F" ? "Feminino" : "—"}</span>
                      <span>{d.age != null ? `${d.age} anos` : "—"}</span>
                      <span>{d.education || "—"}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </TabsContent>

          {/* Documentos Tab */}
          <TabsContent value="documentos" className="mt-4 space-y-4">
            <FarmerDocuments farmerId={apiFarmer!.id} documents={profile.documents} documentTypes={profile.options.document_types} canEdit={canUpdate && !apiFarmer!.is_removed} onChange={refetchProfile} />
          </TabsContent>

          {/* Conformação Tab */}
          {/* Financeiro Tab — incentivos + compras POS + transações manuais (substitui as antigas abas Incentivos e Conformação) */}
          <TabsContent value="financeiro" className="mt-4 space-y-6">
            {(() => {
              // Totais, conformação e movimentos já vêm calculados da API.
              const fin = profile.financial;
              const totalIncentivos = fin.incentives_total;
              const totalCompras = fin.purchases_total;
              const saldo = fin.balance;
              const percentUsado = fin.usage_percent;
              const totalComprasCount = fin.purchases_count;

              return (
                <>
                  {/* Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <Card className="p-5">
                      <div className="flex items-center gap-2 mb-1">
                        <ArrowDownRight className="h-4 w-4 text-primary" />
                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Incentivos Recebidos</p>
                      </div>
                      <p className="text-2xl font-bold font-heading text-primary">{totalIncentivos.toLocaleString("pt-AO")} Kz</p>
                      <p className="text-xs text-muted-foreground mt-1">{fin.incentives_count} distribuição(ões)</p>
                    </Card>
                    <Card className="p-5">
                      <div className="flex items-center gap-2 mb-1">
                        <ArrowUpRight className="h-4 w-4 text-destructive" />
                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Compras Realizadas</p>
                      </div>
                      <p className="text-2xl font-bold font-heading text-destructive">{totalCompras.toLocaleString("pt-AO")} Kz</p>
                      <p className="text-xs text-muted-foreground mt-1">{totalComprasCount} compra(s)</p>
                    </Card>
                    <Card className="p-5">
                      <div className="flex items-center gap-2 mb-1">
                        <CreditCard className="h-4 w-4" style={{ color: "hsl(var(--success))" }} />
                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Saldo Disponível</p>
                      </div>
                      <p className="text-2xl font-bold font-heading" style={{ color: saldo >= 0 ? "hsl(var(--success))" : "hsl(var(--destructive))" }}>
                        {saldo.toLocaleString("pt-AO")} Kz
                      </p>
                    </Card>
                    <Card className="p-5">
                      <div className="flex items-center gap-2 mb-1">
                        <Scale className="h-4 w-4 text-muted-foreground" />
                        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Taxa de Utilização</p>
                      </div>
                      <p className="text-2xl font-bold font-heading">{percentUsado.toFixed(1)}%</p>
                      <Progress value={percentUsado} className="h-2 mt-2" />
                    </Card>
                  </div>

                  {/* Conformação Status */}
                  <Card className="p-5">
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                        saldo >= 0 ? "bg-primary/10" : "bg-destructive/10"
                      }`}>
                        <Scale className={`h-5 w-5 ${saldo >= 0 ? "text-primary" : "text-destructive"}`} />
                      </div>
                      <div>
                        <h3 className="font-heading font-semibold text-base">Estado da Conformação</h3>
                        <p className="text-xs text-muted-foreground">{fin.compliance.message}</p>
                      </div>
                      <Badge className={`ml-auto ${
                        fin.compliance.status === "sem_movimentos" ? "bg-muted text-muted-foreground" :
                        fin.compliance.status === "nao_conformado" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
                      }`}>
                        {fin.compliance.label}
                      </Badge>
                    </div>
                  </Card>

                  {/* Movimentos (paginados na API) */}
                  <FarmerFinancialMovements farmerId={apiFarmer!.id} />
                </>
              );
            })()}

            {/* Histórico de saldos (valor_recebido / total_gasto / saldo_final) */}
            <FarmerBalanceHistory farmerId={apiFarmer!.id} />
          </TabsContent>

          <TabsContent value="patec" className="mt-4 space-y-4">
            {(() => {
              const patec = profile.patec;
              if (!patec) {
                return (
                  <Card className="p-12 text-center">
                    <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-muted-foreground">Nenhum pacote tecnológico atribuído a este produtor</p>
                  </Card>
                );
              }

              const groupIcons: Record<string, typeof Package> = { agricultura: Sprout, pecuaria: Beef };

              return (
                <Card className="p-4 md:p-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
                      <Package className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-heading font-semibold text-base md:text-lg">{patec.title}</h3>
                      {patec.description && (
                        <p className="text-xs text-muted-foreground">{patec.description}</p>
                      )}
                    </div>
                    <Badge className="ml-auto text-xs">{patec.code}</Badge>
                  </div>

                  {patec.items_count === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      Este pacote ainda não tem itens de composição registados.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
                      {patec.groups.map((group) => {
                        const Icon = groupIcons[group.key] || Package;
                        return (
                          <div key={group.key} className="space-y-2">
                            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                              <Icon className="h-3.5 w-3.5" /> {group.label}
                            </h4>
                            <ul className="space-y-1">
                              {group.items.map((item) => (
                                <li key={item.id} className="text-sm flex items-center gap-2">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                                  {item.name}
                                  {item.base_quantity != null && (
                                    <span className="text-xs text-muted-foreground">({item.base_quantity.toLocaleString("pt-AO")}{item.unit ? ` ${item.unit}` : ""})</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })()}
          </TabsContent>


          {/* Cartão ID Tab */}
          <TabsContent value="cartao" className="mt-4 space-y-4">
            <FarmerCardTab farmerId={apiFarmer?.id} farmerCode={id} farmerInfo={farmerInfo} signedPhotos={farmerInfo?.photos} />
          </TabsContent>
        </Tabs>
      </motion.div>
      {/* Image Zoom Modal with Navigation */}
      <Dialog open={!!zoomedImage} onOpenChange={(open) => !open && setZoomedImageIndex(null)}>
        <DialogContent className="max-w-2xl p-2">
          <DialogHeader className="px-4 pt-2">
            <DialogTitle className="text-sm">{zoomedImage?.label}</DialogTitle>
          </DialogHeader>
          {zoomedImage && (
            <div className="relative">
              <img src={zoomedImage.src} alt={zoomedImage.label} className="w-full max-h-[75vh] object-contain rounded-lg" />
              {allImages.length > 1 && (
                <>
                  <button
                    onClick={() => navigateImage(-1)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-background/80 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-background transition-colors shadow-md"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => navigateImage(1)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-background/80 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-background transition-colors shadow-md"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
              <p className="text-center text-xs text-muted-foreground mt-2">
                {(zoomedImageIndex ?? 0) + 1} / {allImages.length}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover agricultor?</AlertDialogTitle>
            <AlertDialogDescription>
              O produtor <strong>{farmer.name}</strong> ({farmer.id}) deixa de aparecer nas listagens. Os dados associados são mantidos e pode restaurá-lo a qualquer momento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                try {
                  await farmersApi.remove(apiFarmer!.id);
                  toast.success(`${farmer.name} foi removido`);
                  navigate("/agricultores");
                } catch (err) {
                  toast.error("Erro ao remover agricultor: " + getErrorMessage(err));
                }
              }}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default FarmerProfile;
