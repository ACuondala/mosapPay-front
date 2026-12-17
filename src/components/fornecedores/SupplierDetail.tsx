import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import {
  AlertTriangle, ArrowLeft, CheckCircle2, Edit2, ImageMinus, ImagePlus, KeyRound, Loader2, Mail, MapPin, Monitor,
  MoreHorizontal, Package, Phone, Power, RotateCcw, Store, Trash2, UserCheck, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorState } from "@/components/ui/error-state";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { suppliersApi, type ApiSupplier } from "@/integrations/api/suppliers";
import { ConfirmDialog, Field, StatusBadge, SupplierLogo } from "./shared";
import SupplierFormDialog from "./SupplierFormDialog";
import { SUPPLIERS_KEY } from "./keys";
import SupplierProductsTab from "./SupplierProductsTab";
import SupplierStoresTab from "./SupplierStoresTab";
import SupplierPosTab from "./SupplierPosTab";
import { backofficeSource } from "./catalogSource";

const formatDate = (iso: string | null) => (iso ? format(new Date(iso), "dd MMM yyyy", { locale: pt }) : "");

/**
 * Detalhe do fornecedor. As ações aparecem conforme as permissões; a API
 * volta a verificar tudo (estado, conta já criada, operações antes de eliminar).
 */
export default function SupplierDetail({ supplierId, onBack }: { supplierId: string; onBack: () => void }) {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("suppliers.update");
  const canApprove = hasPermission("suppliers.approve");
  const canToggle = hasPermission("suppliers.deactivate");
  const canDelete = hasPermission("suppliers.delete");


  const { data: supplier, isLoading, isError, refetch } = useQuery({
    queryKey: [...SUPPLIERS_KEY, supplierId],
    queryFn: () => suppliersApi.get(supplierId),
  });
  // Só consulta: sem vendedores, e o histórico do stock só com a empresa aprovada.
  const canSetLimit = hasPermission("suppliers.update");
  const catalogSource = useMemo(
    () => backofficeSource(supplierId, supplier?.status === "ativo", canSetLimit),
    [supplierId, supplier?.status, canSetLimit],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);

  const refresh = (updated?: ApiSupplier) => {
    if (updated) qc.setQueryData([...SUPPLIERS_KEY, supplierId], updated);
    qc.invalidateQueries({ queryKey: SUPPLIERS_KEY });
  };

  const activate = useMutation({
    mutationFn: () => suppliersApi.activate(supplierId),
    onSuccess: (s) => {
      if (supplier?.status !== "pendente") toast.success("Fornecedor reativado");
      else if (!supplier.user && s.user) toast.success(`Fornecedor aprovado. Enviámos a ${s.user.email} o acesso à plataforma, com o link para definir a palavra-passe.`);
      else if (!s.user) toast.success("Fornecedor aprovado. Não tem e-mail: crie a conta de acesso para lhe enviar o acesso.");
      else toast.success("Fornecedor aprovado");
      refresh(s);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const logo = useMutation({
    mutationFn: (file: File | null) => (file ? suppliersApi.uploadLogo(supplierId, file) : suppliersApi.deleteLogo(supplierId)),
    onSuccess: (s) => { toast.success(s.logo_url ? "Logótipo atualizado" : "Logótipo removido"); refresh(s); },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: () => suppliersApi.remove(supplierId),
    onSuccess: () => { toast.success("Fornecedor eliminado"); qc.invalidateQueries({ queryKey: SUPPLIERS_KEY }); onBack(); },
    onError: (err) => { toast.error(getErrorMessage(err)); setDeleteOpen(false); },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !supplier) {
    return <ErrorState title="Não foi possível carregar o fornecedor" onRetry={() => refetch()} />;
  }

  const isPending = supplier.status === "pendente";
  const isActive = supplier.status === "ativo";
  const canActivate = isPending ? canApprove : !isActive && canToggle;
  const hasMenu = canEdit || (canToggle && !isPending && isActive) || canDelete;

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={onBack}>
        <ArrowLeft className="mr-1 h-4 w-4" /> Fornecedores
      </Button>

      <Card className="overflow-hidden rounded-2xl">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <SupplierLogo url={supplier.logo_url} version={supplier.updated_at} className="h-16 w-16" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-heading text-xl font-bold md:text-2xl">{supplier.name}</h1>
                <StatusBadge status={supplier.status} />
                {supplier.shortcode && <Badge variant="secondary" className="font-mono text-[11px]">{supplier.shortcode}</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {supplier.contact_name && <span className="inline-flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" />{supplier.contact_name}</span>}
                <span>NIF: {supplier.nif ?? "—"}</span>
                {supplier.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{supplier.phone}</span>}
                {supplier.email && <span className="inline-flex min-w-0 items-center gap-1"><Mail className="h-3.5 w-3.5" /><span className="truncate">{supplier.email}</span></span>}
                <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{supplier.municipality?.name}, {supplier.municipality?.province?.name}</span>
              </div>
              {(supplier.provinces?.length ?? 0) > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs text-muted-foreground">Atua em:</span>
                  {supplier.provinces!.map((p) => <Badge key={p.id} variant="outline" className="text-[11px] font-normal">{p.name}</Badge>)}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {canActivate && (
                <Button size="sm" onClick={() => activate.mutate()} disabled={activate.isPending}>
                  {activate.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : isPending ? <UserCheck className="mr-1 h-4 w-4" /> : <RotateCcw className="mr-1 h-4 w-4" />}
                  {isPending ? "Aprovar" : "Reativar"}
                </Button>
              )}
              {canToggle && isPending && (
                <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDeactivateOpen(true)}>
                  <XCircle className="mr-1 h-4 w-4" /> Recusar
                </Button>
              )}
              {canEdit && isActive && !supplier.user && (
                <Button size="sm" variant="outline" onClick={() => setAccountOpen(true)}>
                  <KeyRound className="mr-1 h-4 w-4" /> Criar conta de acesso
                </Button>
              )}
              {hasMenu && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="outline" className="h-9 w-9" aria-label="Mais ações"><MoreHorizontal className="h-4 w-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {canEdit && <DropdownMenuItem onSelect={() => setEditOpen(true)}><Edit2 className="mr-2 h-4 w-4" />Editar dados</DropdownMenuItem>}
                    {canEdit && <DropdownMenuItem onSelect={() => logoInput.current?.click()}><ImagePlus className="mr-2 h-4 w-4" />{supplier.logo_url ? "Trocar logótipo" : "Enviar logótipo"}</DropdownMenuItem>}
                    {canEdit && supplier.logo_url && <DropdownMenuItem onSelect={() => logo.mutate(null)}><ImageMinus className="mr-2 h-4 w-4" />Remover logótipo</DropdownMenuItem>}
                    {canToggle && !isPending && isActive && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setDeactivateOpen(true)} className="text-destructive focus:text-destructive"><Power className="mr-2 h-4 w-4" />Desativar</DropdownMenuItem>
                      </>
                    )}
                    {canDelete && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Eliminar</DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <input
                ref={logoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) logo.mutate(f); e.target.value = ""; }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            {supplier.user ? (
              <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-success" />Conta de acesso: {supplier.user.email}</span>
            ) : (
              <span>{isActive ? "Sem conta de acesso" : "A conta de acesso cria-se depois de aprovar"}</span>
            )}
            {supplier.activated_at && <span>Aprovado a {formatDate(supplier.activated_at)}{supplier.activated_by ? ` por ${supplier.activated_by.name}` : ""}</span>}
            <span>Registado a {formatDate(supplier.created_at)}</span>
          </div>

          {supplier.status === "inativo" && supplier.deactivation_reason && (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm">
              <span className="font-medium">{supplier.activated_at ? "Desativado" : "Registo recusado"}</span>
              {supplier.deactivated_at && ` a ${formatDate(supplier.deactivated_at)}`}
              {supplier.deactivated_by && ` por ${supplier.deactivated_by.name}`}: {supplier.deactivation_reason}
            </div>
          )}
        </CardContent>
      </Card>

      {canEdit && !isActive && (
        <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning" />
          <span>
            {isPending
              ? `Aprove o fornecedor para poder registar produtos; as lojas, os terminais POS e os vendedores são registados pelo fornecedor no portal.${supplier.email && !supplier.user ? ` Ao aprovar, é criada a conta de acesso e enviado a ${supplier.email} o link para definir a palavra-passe.` : ""}`
              : "O fornecedor está inativo: reative-o para registar produtos."}
          </span>
        </div>
      )}

      <Tabs defaultValue="produtos" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="produtos" className="gap-1.5"><Package className="h-4 w-4" />Produtos ({supplier.products_count ?? 0})</TabsTrigger>
          <TabsTrigger value="lojas" className="gap-1.5"><Store className="h-4 w-4" />Lojas ({supplier.stores_count ?? 0})</TabsTrigger>
          <TabsTrigger value="pos" className="gap-1.5"><Monitor className="h-4 w-4" />Terminais POS ({supplier.pos_count ?? 0})</TabsTrigger>
        </TabsList>
        <TabsContent value="produtos" className="mt-0"><SupplierProductsTab source={catalogSource} /></TabsContent>
        {/* Lojas, POS e vendedores: só consulta; quem os cria é o fornecedor, no portal. */}
        <TabsContent value="lojas" className="mt-0"><SupplierStoresTab source={catalogSource} /></TabsContent>
        <TabsContent value="pos" className="mt-0"><SupplierPosTab source={catalogSource} /></TabsContent>
      </Tabs>

      <SupplierFormDialog open={editOpen} onOpenChange={setEditOpen} supplier={supplier} onSaved={(s) => refresh(s)} />
      <DeactivateDialog supplier={supplier} open={deactivateOpen} onOpenChange={setDeactivateOpen} onDone={refresh} />
      <AccountDialog supplier={supplier} open={accountOpen} onOpenChange={setAccountOpen} onDone={refresh} />
      <ConfirmDialog
        open={deleteOpen}
        title="Eliminar o fornecedor?"
        description={`"${supplier.name}" será eliminado. Só é possível sem lojas, POS, vendedores ou produtos; com histórico, desative-o.`}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}

/** Mínimo do motivo (igual ao da API, DeactivateSupplierRequest::MIN_REASON). */
const MIN_REASON = 15;

/**
 * Desativar um fornecedor ou, se ainda está pendente, recusar o registo: aí
 * a empresa recebe um e-mail com o motivo.
 */
function DeactivateDialog({ supplier, open, onOpenChange, onDone }: {
  supplier: ApiSupplier; open: boolean; onOpenChange: (o: boolean) => void; onDone: (s: ApiSupplier) => void;
}) {
  const rejecting = supplier.status === "pendente";
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const length = reason.trim().length;
  const mutation = useMutation({
    mutationFn: () => suppliersApi.deactivate(supplier.id, reason.trim()),
    onSuccess: (s) => {
      toast.success(rejecting
        ? s.email ? `Registo recusado. Enviámos o motivo para ${s.email}.` : "Registo recusado. O fornecedor não tem e-mail para receber o motivo."
        : "Fornecedor desativado");
      onDone(s);
      setReason("");
      onOpenChange(false);
    },
    onError: (err) => setError(getFieldErrors(err).reason ?? getErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !mutation.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{rejecting ? `Recusar o registo de ${supplier.name}?` : `Desativar ${supplier.name}?`}</DialogTitle>
          <DialogDescription>
            {rejecting
              ? supplier.email
                ? `A empresa recebe um e-mail em ${supplier.email} com o motivo. Explique o que falta ou está errado.`
                : "O fornecedor não tem e-mail: o motivo fica só registado aqui."
              : "Deixa de poder vender. O histórico mantém-se e pode ser reativado mais tarde."}
          </DialogDescription>
        </DialogHeader>
        <Field label={rejecting ? "Motivo da recusa" : "Motivo"} htmlFor="deactivate-reason" required error={error}>
          <Textarea
            id="deactivate-reason"
            rows={4}
            value={reason}
            onChange={(e) => { setReason(e.target.value); setError(undefined); }}
            placeholder={rejecting ? "Ex.: falta o alvará comercial e o NIF não corresponde à empresa" : "Ex.: contrato terminado no fim da campanha"}
            maxLength={1000}
            autoFocus
          />
          <p className={`mt-1 text-xs ${length < MIN_REASON ? "text-muted-foreground" : "text-success"}`}>
            {length < MIN_REASON ? `Mínimo ${MIN_REASON} caracteres (faltam ${MIN_REASON - length}).` : `${length} caracteres.`}
          </p>
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button>
          <Button variant="destructive" onClick={() => mutation.mutate()} disabled={length < MIN_REASON || mutation.isPending}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{rejecting ? "Recusar" : "Desativar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AccountDialog({ supplier, open, onOpenChange, onDone }: {
  supplier: ApiSupplier; open: boolean; onOpenChange: (o: boolean) => void; onDone: (s: ApiSupplier) => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (open) { setEmail(supplier.email ?? ""); setError(undefined); }
  }, [open, supplier.email]);

  const mutation = useMutation({
    mutationFn: () => suppliersApi.createAccount(supplier.id, email),
    onSuccess: (s) => {
      toast.success(`Conta criada. Enviámos um e-mail a ${s.user?.email} para definir a password.`);
      onDone(s);
      onOpenChange(false);
    },
    onError: (err) => setError(getFieldErrors(err).email ?? getErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !mutation.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Conta de acesso</DialogTitle>
          <DialogDescription>
            Cria um utilizador com o perfil Fornecedor, com acesso às províncias onde a empresa atua. Recebe por e-mail o link para definir a password.
          </DialogDescription>
        </DialogHeader>
        <Field label="E-mail da conta" required error={error}>
          <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(undefined); }} placeholder="geral@empresa.ao" />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button>
          <Button onClick={() => mutation.mutate()} disabled={!email.trim() || mutation.isPending}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Criar conta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
