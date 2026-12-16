import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Info, Loader2, LogIn, Mail, MapPin, Plus, Store, Trash2, User, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { supplierRegistrationApi, type RegistrationLocation } from "@/integrations/api/suppliers";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { cn } from "@/lib/utils";

interface StoreForm {
  name: string;
  province_id: string;
  municipality_id: string;
  address: string;
  phone: string;
  manager_name: string;
  manager_phone: string;
}

const emptyStore = (): StoreForm => ({ name: "", province_id: "", municipality_id: "", address: "", phone: "", manager_name: "", manager_phone: "" });
const emptyCompany = { name: "", contact_name: "", nif: "", email: "", phone: "", address: "", province_id: "", municipality_id: "" };

/** Campos do passo 1: um erro num deles leva de volta a esse passo. */
const COMPANY_FIELDS = ["name", "contact_name", "nif", "email", "phone", "address", "municipality_id"];
const orNull = (v: string) => v.trim() || null;

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive">{message}</p> : null;
}

/** Província e município (ids), a partir das localizações públicas. */
function LocationSelects({ locations, provinceId, municipalityId, onChange, error, compact }: {
  locations: RegistrationLocation[];
  provinceId: string;
  municipalityId: string;
  onChange: (provinceId: string, municipalityId: string) => void;
  error?: string;
  compact?: boolean;
}) {
  const municipalities = locations.find((p) => p.id === provinceId)?.municipalities ?? [];
  const size = compact ? "h-9 text-sm" : "";
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className={compact ? "text-xs" : undefined}>Província *</Label>
          <Select value={provinceId} onValueChange={(v) => onChange(v, "")}>
            <SelectTrigger className={size}><SelectValue placeholder="Selecionar" /></SelectTrigger>
            <SelectContent>{locations.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className={compact ? "text-xs" : undefined}>Município *</Label>
          <Select value={municipalityId} onValueChange={(v) => onChange(provinceId, v)} disabled={!provinceId}>
            <SelectTrigger className={cn(size, error && "border-destructive")}><SelectValue placeholder={provinceId ? "Selecionar" : "Escolha a província"} /></SelectTrigger>
            <SelectContent>{municipalities.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <FieldError message={error} />
    </div>
  );
}

/**
 * Registo público de empresas fornecedoras. A API valida tudo (NIF único,
 * lojas, telefones), cria a empresa pendente e as lojas inativas; a equipa
 * MOSAP3 aprova e cria a conta de acesso. O login é em /auth.
 */
const FornecedorAuth = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = empresa, 2 = lojas
  const [company, setCompany] = useState(emptyCompany);
  const [stores, setStores] = useState<StoreForm[]>([emptyStore()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);

  const { data: locations = [], isLoading: loadingLocations } = useQuery({
    queryKey: ["supplier-registration", "locations"],
    queryFn: supplierRegistrationApi.locations,
    staleTime: 30 * 60_000,
  });

  const setField = (field: keyof typeof emptyCompany, value: string) => {
    setCompany((c) => ({ ...c, [field]: value }));
    setErrors(({ [field]: _removed, ...rest }) => rest);
  };
  const updateStore = (idx: number, patch: Partial<StoreForm>) => {
    setStores((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !Object.keys(patch).some((f) => k === `stores.${idx}.${f}`))));
  };

  const register = useMutation({
    mutationFn: () => supplierRegistrationApi.register({
      name: company.name,
      contact_name: company.contact_name,
      nif: company.nif,
      email: company.email,
      phone: orNull(company.phone),
      address: orNull(company.address),
      municipality_id: company.municipality_id,
      stores: stores.map((s) => ({
        name: s.name,
        municipality_id: s.municipality_id,
        address: orNull(s.address),
        phone: orNull(s.phone),
        manager_name: orNull(s.manager_name),
        manager_phone: orNull(s.manager_phone),
      })),
    }),
    onSuccess: (res) => setDone(res.data.name),
    onError: (err) => {
      const fields = getFieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).some((k) => COMPANY_FIELDS.includes(k))) setStep(1);
      toast.error(Object.keys(fields).length ? "Corrija os campos assinalados." : getErrorMessage(err));
    },
  });

  const step1Ready = company.name.trim() && company.contact_name.trim() && company.nif.trim() && company.email.trim() && company.municipality_id;
  const step2Ready = stores.length > 0 && stores.every((s) => s.name.trim() && s.municipality_id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) { if (step1Ready) setStep(2); return; }
    if (step2Ready && !register.isPending) register.mutate();
  };

  const provinceName = useMemo(() => new Map(locations.map((p) => [p.id, p.name])), [locations]);
  const goToLogin = () => navigate("/auth?profile=fornecedor");

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "linear-gradient(135deg, hsl(130 55% 25%), hsl(150 25% 12%))" }}>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-lg">
        <button type="button" onClick={() => navigate("/auth")} className="flex items-center gap-1.5 text-xs text-primary-foreground/80 hover:text-primary-foreground mb-4 transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao acesso Backoffice
        </button>
        <div className="flex flex-col items-center mb-6">
          <div className="bg-card rounded-2xl p-3 mb-3 shadow-lg">
            <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.supplierAuth} />
          </div>
          <h1 className="text-2xl font-bold text-primary-foreground font-heading">MOSAP3Pay</h1>
          <p className="text-sm mt-1 text-primary-foreground/70">Portal do Fornecedor</p>
        </div>

        <Card className="p-6 shadow-xl">
          {done ? (
            <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4 py-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15">
                <CheckCircle2 className="h-8 w-8 text-success" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">Registo recebido</h2>
                <p className="text-sm text-muted-foreground">
                  A <span className="font-medium text-foreground">{done}</span> ficou pendente de aprovação. A equipa MOSAP3 revê os dados e,
                  depois de aprovar, envia para <span className="font-medium text-foreground">{company.email.trim().toLowerCase()}</span> o link para definir a password.
                </p>
              </div>
              <Button className="w-full" onClick={goToLogin}><LogIn className="mr-2 h-4 w-4" /> Ir para o login</Button>
            </motion.div>
          ) : (
            <>
              <div className="flex items-start gap-2 bg-info/10 border border-info/20 rounded-lg px-3 py-2.5 mb-4 text-xs">
                <Info className="h-4 w-4 flex-shrink-0 mt-0.5 text-info" />
                <p className="text-muted-foreground">
                  Registe aqui a sua empresa. Se já tem conta,{" "}
                  <button type="button" onClick={goToLogin} className="underline font-medium text-primary hover:text-primary/80">entre no Portal do Fornecedor</button>.
                </p>
              </div>

              <div className="flex rounded-lg bg-muted p-1 mb-5">
                <button type="button" onClick={goToLogin} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-medium transition-all text-muted-foreground hover:text-foreground">
                  <LogIn className="h-4 w-4" /> Entrar
                </button>
                <button type="button" className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-medium bg-card shadow-sm text-foreground" aria-current="page">
                  <UserPlus className="h-4 w-4" /> Registar
                </button>
              </div>

              <div className="flex items-center gap-2 mb-5">
                {[1, 2].map((s) => (
                  <div key={s} className="flex-1 flex flex-col items-center gap-1">
                    <div className={`h-1.5 w-full rounded-full transition-colors ${s <= step ? "bg-primary" : "bg-muted"}`} />
                    <span className={`text-[10px] ${s <= step ? "text-foreground" : "text-muted-foreground"}`}>{s === 1 ? "Empresa" : "Lojas"}</span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <AnimatePresence mode="wait">
                  {step === 1 && (
                    <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-3">
                      <div className="space-y-1.5">
                        <Label>Nome completo do responsável *</Label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input placeholder="Ex: João Manuel Silva" value={company.contact_name} onChange={(e) => setField("contact_name", e.target.value)} className="pl-10" maxLength={255} autoComplete="name" />
                        </div>
                        <FieldError message={errors.contact_name} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Nome da empresa / razão social *</Label>
                        <div className="relative">
                          <Store className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input placeholder="Ex: AgroSupply Angola, Lda" value={company.name} onChange={(e) => setField("name", e.target.value)} className="pl-10" maxLength={255} autoComplete="organization" />
                        </div>
                        <FieldError message={errors.name} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Email de contacto *</Label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input type="email" placeholder="email@empresa.ao" value={company.email} onChange={(e) => setField("email", e.target.value)} className="pl-10" autoComplete="email" />
                        </div>
                        {errors.email ? <FieldError message={errors.email} /> : (
                          <p className="text-xs text-muted-foreground">Depois de aprovada a empresa, o acesso é enviado para este email.</p>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>NIF *</Label>
                          <Input placeholder="10 dígitos" value={company.nif} onChange={(e) => setField("nif", e.target.value)} inputMode="numeric" maxLength={14} />
                          <FieldError message={errors.nif} />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Telefone geral</Label>
                          <Input type="tel" placeholder="+244 ..." value={company.phone} onChange={(e) => setField("phone", e.target.value)} autoComplete="tel" />
                          <FieldError message={errors.phone} />
                        </div>
                      </div>
                      <div className="rounded-lg border p-3 space-y-3">
                        <p className="text-xs font-semibold text-muted-foreground">Sede</p>
                        {loadingLocations ? <div className="h-9 animate-pulse rounded-md bg-muted" /> : (
                          <LocationSelects
                            locations={locations}
                            provinceId={company.province_id}
                            municipalityId={company.municipality_id}
                            onChange={(p, m) => { setCompany((c) => ({ ...c, province_id: p, municipality_id: m })); setErrors(({ municipality_id: _r, ...rest }) => rest); }}
                            error={errors.municipality_id}
                          />
                        )}
                        <div className="space-y-1.5">
                          <Label>Endereço da sede</Label>
                          <Input placeholder="Rua, Bairro, Cidade" value={company.address} onChange={(e) => setField("address", e.target.value)} maxLength={1000} />
                          <FieldError message={errors.address} />
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium">Lojas / pontos de venda</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => setStores((p) => [...p, emptyStore()])} className="gap-1" disabled={stores.length >= 20}>
                          <Plus className="h-3.5 w-3.5" /> Adicionar loja
                        </Button>
                      </div>
                      <FieldError message={errors.stores} />

                      <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
                        {stores.map((store, idx) => (
                          <div key={idx} className="border border-border rounded-lg p-3 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> Loja {idx + 1}</span>
                              {stores.length > 1 && (
                                <Button type="button" variant="ghost" size="sm" onClick={() => setStores((p) => p.filter((_, i) => i !== idx))} className="h-7 w-7 p-0 text-destructive" aria-label={`Remover loja ${idx + 1}`}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">Nome da loja *</Label>
                              <Input placeholder="Ex: Loja Central Luanda" value={store.name} onChange={(e) => updateStore(idx, { name: e.target.value })} className="h-9 text-sm" maxLength={255} />
                              <FieldError message={errors[`stores.${idx}.name`]} />
                            </div>
                            <LocationSelects
                              compact
                              locations={locations}
                              provinceId={store.province_id}
                              municipalityId={store.municipality_id}
                              onChange={(p, m) => updateStore(idx, { province_id: p, municipality_id: m })}
                              error={errors[`stores.${idx}.municipality_id`]}
                            />
                            <div className="space-y-1.5">
                              <Label className="text-xs">Endereço</Label>
                              <Input placeholder="Rua, Bairro" value={store.address} onChange={(e) => updateStore(idx, { address: e.target.value })} className="h-9 text-sm" maxLength={1000} />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">Telefone da loja</Label>
                              <Input type="tel" placeholder="+244 ..." value={store.phone} onChange={(e) => updateStore(idx, { phone: e.target.value })} className="h-9 text-sm" />
                              <FieldError message={errors[`stores.${idx}.phone`]} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label className="text-xs">Responsável da loja</Label>
                                <Input placeholder="Nome do gerente" value={store.manager_name} onChange={(e) => updateStore(idx, { manager_name: e.target.value })} className="h-9 text-sm" maxLength={255} />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Tel. responsável</Label>
                                <Input type="tel" placeholder="+244 ..." value={store.manager_phone} onChange={(e) => updateStore(idx, { manager_phone: e.target.value })} className="h-9 text-sm" />
                                <FieldError message={errors[`stores.${idx}.manager_phone`]} />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="bg-muted/50 rounded-lg p-3 space-y-1.5 text-sm">
                        <p className="font-medium text-xs text-muted-foreground">Resumo do registo</p>
                        <p><span className="text-muted-foreground">Empresa:</span> {company.name}</p>
                        <p><span className="text-muted-foreground">Responsável:</span> {company.contact_name}</p>
                        <p><span className="text-muted-foreground">Lojas:</span> {stores.filter((s) => s.name.trim()).length}</p>
                        {stores.filter((s) => s.name.trim()).map((s, i) => (
                          <p key={i} className="text-xs text-muted-foreground pl-3">• {s.name}{s.province_id ? ` (${provinceName.get(s.province_id)})` : ""}</p>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex gap-2">
                  {step > 1 && (
                    <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1" disabled={register.isPending}>Voltar</Button>
                  )}
                  <Button type="submit" className="flex-1" disabled={register.isPending || (step === 1 ? !step1Ready : !step2Ready)}>
                    {register.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : step === 1 ? "Continuar" : "Registar empresa"}
                  </Button>
                </div>
              </form>

              <p className="text-xs text-muted-foreground text-center mt-4">
                {step === 1
                  ? "De seguida, indique as lojas ou pontos de venda."
                  : "A equipa MOSAP3 revê e aprova o registo; depois recebe por email o acesso ao portal."}
              </p>
            </>
          )}
        </Card>
      </motion.div>
    </div>
  );
};

export default FornecedorAuth;
