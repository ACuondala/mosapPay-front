import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { supplierPortalApi } from "@/integrations/api/supplierPortal";
import type { ApiSupplier } from "@/integrations/api/suppliers";
import { usePortal } from "@/components/fornecedor/portalContext";
import { PORTAL_KEY } from "@/components/fornecedores/catalogSource";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Camera, Save, Building2, MapPin, Phone, Mail, FileText, Loader2, User, Trash2, Lock } from "lucide-react";
import { compressImage } from "@/lib/imageCompression";
import PageHeader from "@/components/PageHeader";

/**
 * Perfil da empresa no portal. A conta do fornecedor altera os contactos e o
 * logótipo; nome, NIF, shortcode e município são geridos pelo backoffice.
 */
const FornecedorPerfil = () => {
  const { portal, isSeller } = usePortal();
  const queryClient = useQueryClient();
  const [data, setData] = useState<ApiSupplier | null>(portal?.supplier ?? null);
  const [loading, setLoading] = useState(!portal);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const canEdit = !isSeller;

  const [form, setForm] = useState({ contact_name: "", phone: "", email: "", address: "" });

  const fillForm = (s: ApiSupplier) => {
    setData(s);
    setForm({
      contact_name: s.contact_name || "",
      phone: s.phone || "",
      email: s.email || "",
      address: s.address || "",
    });
  };

  useEffect(() => {
    let cancelled = false;
    supplierPortalApi.me()
      .then((me) => { if (!cancelled) fillForm(me.supplier); })
      .catch((err) => { if (!cancelled) toast.error(getErrorMessage(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // O logótipo é servido pela API com o token: carregado como blob.
  const hasLogo = !!data?.logo_url;
  const logoVersion = data?.updated_at;
  useEffect(() => {
    if (!hasLogo) { setLogoSrc(null); return; }
    let url: string | null = null;
    let cancelled = false;
    supplierPortalApi.logoBlob().then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setLogoSrc(url);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [hasLogo, logoVersion]);

  const refreshPortal = () => queryClient.invalidateQueries({ queryKey: PORTAL_KEY });

  const handleSave = async () => {
    setSaving(true);
    setErrors({});
    try {
      const updated = await supplierPortalApi.updateProfile({
        contact_name: form.contact_name.trim() || null,
        phone: form.phone.replace(/\s+/g, "") || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
      });
      fillForm(updated);
      refreshPortal();
      toast.success("Informações actualizadas com sucesso");
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err));
    }
    setSaving(false);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const compressed = await compressImage(file, 512, 0.8);
      const blob = await fetch(compressed).then((r) => r.blob());
      setData(await supplierPortalApi.uploadLogo(blob));
      refreshPortal();
      toast.success("Logotipo actualizado");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleLogoDelete = async () => {
    if (!window.confirm("Remover o logotipo?")) return;
    setUploading(true);
    try {
      setData(await supplierPortalApi.deleteLogo());
      refreshPortal();
      toast.success("Logotipo removido");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const readOnly = (label: string, value: string | null | undefined, icon?: React.ReactNode) => (
    <div className="space-y-2">
      <Label className="flex items-center gap-1.5">{icon}{label}</Label>
      <Input value={value || "—"} disabled readOnly />
    </div>
  );

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader title="Perfil da Empresa" description="Configure as informações da sua empresa" icon={Building2} />

      {/* Logo */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Logotipo</CardTitle>
          <CardDescription>Imagem exibida nos documentos e no portal</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-6">
          <div className="relative group">
            {logoSrc ? (
              <img src={logoSrc} alt="Logo" className="h-24 w-24 rounded-xl object-cover border border-border" />
            ) : (
              <div className="h-24 w-24 rounded-xl bg-muted flex items-center justify-center border border-border">
                <Building2 className="h-10 w-10 text-muted-foreground" />
              </div>
            )}
            {canEdit && (
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                aria-label="Alterar logotipo"
                className="absolute inset-0 rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex items-center justify-center"
              >
                {uploading ? <Loader2 className="h-6 w-6 text-white animate-spin" /> : <Camera className="h-6 w-6 text-white" />}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleLogoUpload} />
          </div>
          <div className="space-y-2">
            {canEdit ? (
              <>
                <p className="text-sm font-medium">Clique na imagem para alterar</p>
                <p className="text-xs text-muted-foreground">JPG, PNG ou WebP — máx. 2 MB</p>
                {hasLogo && (
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-destructive" onClick={handleLogoDelete} disabled={uploading}>
                    <Trash2 className="h-3.5 w-3.5 mr-1" /> Remover
                  </Button>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Só a conta do fornecedor pode alterar o logotipo.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Dados geridos pelo backoffice */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informações Gerais</CardTitle>
          <CardDescription className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Nome, NIF, shortcode e localização são alterados pela administração.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {readOnly("Nome da Loja", data?.name, <Building2 className="h-3.5 w-3.5" />)}
            {readOnly("NIF", data?.nif, <FileText className="h-3.5 w-3.5" />)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {readOnly("Código curto (shortcode)", data?.shortcode)}
            {readOnly("Localização", [data?.municipality?.name, data?.municipality?.province?.name].filter(Boolean).join(", "), <MapPin className="h-3.5 w-3.5" />)}
          </div>
        </CardContent>
      </Card>

      {/* Contactos (editáveis pela conta do fornecedor) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contactos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="perfil-contacto" className="flex items-center gap-1.5">
              <User className="h-3.5 w-3.5" /> Pessoa de contacto
            </Label>
            <Input
              id="perfil-contacto"
              value={form.contact_name}
              onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
              placeholder="Nome do responsável"
              disabled={!canEdit}
            />
            {errors.contact_name && <p className="text-xs text-destructive">{errors.contact_name}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="perfil-telefone" className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> Telefone
              </Label>
              <Input
                id="perfil-telefone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+244 9XX XXX XXX"
                disabled={!canEdit}
              />
              {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="perfil-email" className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> Email
              </Label>
              <Input
                id="perfil-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="loja@exemplo.co.ao"
                disabled={!canEdit}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="perfil-endereco">Endereço</Label>
            <Textarea
              id="perfil-endereco"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Rua, bairro, referência..."
              rows={3}
              disabled={!canEdit}
            />
            {errors.address && <p className="text-xs text-destructive">{errors.address}</p>}
          </div>
        </CardContent>
      </Card>

      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
            Guardar Alterações
          </Button>
        </div>
      )}
    </div>
  );
};

export default FornecedorPerfil;
