import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "@/integrations/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, KeyRound, Loader2, UserCog } from "lucide-react";

interface Seller {
  id: string;
  full_name: string;
  username: string;
  email: string | null;
  is_active: boolean;
  must_change_password: boolean;
  failed_attempts: number;
  locked_until: string | null;
  created_at: string;
  store_id: string | null;
  store_name: string | null;
}

interface StoreOption {
  id: string;
  name: string;
  status: string;
}

const emptyForm = { id: null as string | null, full_name: "", username: "", email: "", pin: "", is_active: true, store_id: "" };

const FornecedorVendedores = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const [list, setList] = useState<Seller[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState<Seller | null>(null);
  const [newPin, setNewPin] = useState("");

  const load = async () => {
    if (!supplier?.id) return;
    setLoading(true);
    const [sellersRes, storesRes] = await Promise.all([
      api.get<{ data: Seller[] }>("/supplier-seller", { supplier_id: supplier.id, order_by: "created_at", order_dir: "desc" }).catch((error: any) => { toast.error("Erro ao carregar vendedores: " + error.message); return null; }),
      api.get<{ data: StoreOption[] }>("/supplier-store", { supplier_id: supplier.id, order_by: "name", per_page: 999 }).catch(() => null),
    ]);
    setList(sellersRes?.data || []);
    setStores(storesRes?.data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [supplier?.id]);

  const openNew = () => { setForm(emptyForm); setOpen(true); };
  const openEdit = (s: Seller) => {
    setForm({ id: s.id, full_name: s.full_name, username: s.username, email: s.email || "", pin: "", is_active: s.is_active, store_id: s.store_id || "" });
    setOpen(true);
  };

  const save = async () => {
    if (!form.full_name.trim()) { toast.error("Nome obrigatório"); return; }
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(form.username)) { toast.error("Username inválido (3-30, a-z 0-9 . _ -)"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { toast.error("Email inválido"); return; }
    if (!form.id && !/^\d{4,6}$/.test(form.pin)) { toast.error("PIN deve ter 4 a 6 dígitos"); return; }
    if (form.id && form.pin && !/^\d{4,6}$/.test(form.pin)) { toast.error("Novo PIN inválido"); return; }
    if (!form.store_id) { toast.error("Seleccione a loja onde o vendedor vai trabalhar"); return; }
    setSaving(true);
    try {
      await api.post("/rpc/invoke", {
        name: "supplier_seller_upsert",
        params: {
          _id: form.id,
          _supplier_id: supplier.id,
          _full_name: form.full_name,
          _username: form.username,
          _email: form.email.trim().toLowerCase(),
          _pin: form.pin || null,
          _is_active: form.is_active,
          _store_id: form.store_id,
        },
      });
    } catch (error: any) {
      setSaving(false);
      toast.error(error.message); return;
    }
    setSaving(false);
    toast.success(form.id ? "Vendedor actualizado" : "Vendedor criado");
    setOpen(false);
    load();
  };

  const toggleActive = async (s: Seller) => {
    try {
      await api.post("/rpc/invoke", {
        name: "supplier_seller_upsert",
        params: { _id: s.id, _supplier_id: supplier.id, _full_name: s.full_name, _username: s.username, _email: s.email, _pin: null, _is_active: !s.is_active, _store_id: s.store_id },
      });
    } catch (error: any) { toast.error(error.message); return; }
    toast.success(s.is_active ? "Vendedor desactivado" : "Vendedor activado");
    load();
  };

  const resetPin = async () => {
    if (!resetTarget) return;
    if (!/^\d{4,6}$/.test(newPin)) { toast.error("PIN deve ter 4 a 6 dígitos"); return; }
    try {
      await api.post("/rpc/invoke", {
        name: "supplier_seller_upsert",
        params: { _id: resetTarget.id, _supplier_id: supplier.id, _full_name: resetTarget.full_name, _username: resetTarget.username, _email: resetTarget.email, _pin: newPin, _is_active: resetTarget.is_active, _store_id: resetTarget.store_id },
      });
    } catch (error: any) { toast.error(error.message); return; }
    toast.success("PIN actualizado — o vendedor terá de o alterar no próximo login");
    setResetTarget(null); setNewPin("");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold font-heading flex items-center gap-2"><UserCog className="h-6 w-6 text-primary" /> Vendedores</h1>
          <p className="text-sm text-muted-foreground">Crie utilizadores para as suas lojas. Cada venda fica associada ao vendedor que a fez.</p>
        </div>
        <Button onClick={openNew}><Plus className="h-4 w-4 mr-2" />Novo vendedor</Button>
      </div>

      <Card className="p-0 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />A carregar…</div>
        ) : list.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">Ainda não existem vendedores. Crie o primeiro para começar.</div>
        ) : (
          <>
            {/* Desktop */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Username</TableHead>
                    <TableHead>Email (login)</TableHead>
                    <TableHead>Loja</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acções</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.full_name}</TableCell>
                      <TableCell><code className="text-xs bg-muted px-1.5 py-0.5 rounded">{s.username}</code></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{s.email || "—"}</TableCell>
                      <TableCell className="text-xs">{s.store_name || <span className="text-destructive">Sem loja</span>}</TableCell>
                      <TableCell>
                        <SellerStatusBadge seller={s} />
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(s)}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => { setResetTarget(s); setNewPin(""); }}><KeyRound className="h-4 w-4" /></Button>
                        <Switch checked={s.is_active} onCheckedChange={() => toggleActive(s)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {/* Mobile */}
            <div className="md:hidden divide-y">
              {list.map((s) => (
                <div key={s.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium">{s.full_name}</p>
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded">{s.username}</code>
                      <p className="text-xs text-muted-foreground mt-0.5">{s.email || "—"}</p>
                      <p className="text-xs mt-0.5">{s.store_name || <span className="text-destructive">Sem loja</span>}</p>
                    </div>
                    <SellerStatusBadge seller={s} />
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEdit(s)} className="flex-1"><Pencil className="h-3.5 w-3.5 mr-1" />Editar</Button>
                    <Button variant="outline" size="sm" onClick={() => { setResetTarget(s); setNewPin(""); }} className="flex-1"><KeyRound className="h-3.5 w-3.5 mr-1" />PIN</Button>
                    <Switch checked={s.is_active} onCheckedChange={() => toggleActive(s)} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form.id ? "Editar vendedor" : "Novo vendedor"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Nome completo *</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div>
              <Label>Username *</Label>
              <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} placeholder="ex: maria.silva" />
              <p className="text-xs text-muted-foreground mt-1">3-30 caracteres (a-z, 0-9, . _ -). Único por fornecedor.</p>
            </div>
            <div>
              <Label>Email *</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="vendedor@exemplo.com" />
              <p className="text-xs text-muted-foreground mt-1">O vendedor entra com este email em /auth, tal como o dono da conta.</p>
            </div>
            <div>
              <Label>{form.id ? "Novo PIN (deixar vazio para manter)" : "PIN *"}</Label>
              <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "") })} placeholder="4 a 6 dígitos" />
              <p className="text-xs text-muted-foreground mt-1">Serve de password. No primeiro login (ou após redefinir aqui), o vendedor é obrigado a escolher uma nova.</p>
            </div>
            <div>
              <Label>Loja *</Label>
              <Select value={form.store_id} onValueChange={(v) => setForm({ ...form, store_id: v })}>
                <SelectTrigger>
                  <SelectValue placeholder={stores.length === 0 ? "Nenhuma loja registada" : "Seleccionar"} />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}{s.status !== "Ativo" ? ` (${s.status})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                {stores.length === 0 ? "Crie primeiro uma loja em \"Lojas\"." : "O vendedor pode operar qualquer terminal Ativo desta loja."}
              </p>
            </div>
            <div className="flex items-center gap-2"><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label>Activo</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetTarget} onOpenChange={(o) => { if (!o) { setResetTarget(null); setNewPin(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Redefinir PIN — {resetTarget?.full_name}</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label>Novo PIN</Label>
            <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))} placeholder="4 a 6 dígitos" />
            <p className="text-xs text-muted-foreground">Tentativas falhadas serão também repostas.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setResetTarget(null); setNewPin(""); }}>Cancelar</Button>
            <Button onClick={resetPin}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const SellerStatusBadge = ({ seller }: { seller: Seller }) => {
  if (!seller.is_active) return <Badge variant="secondary">Inactivo</Badge>;
  if (seller.locked_until && new Date(seller.locked_until) > new Date()) return <Badge variant="destructive">Bloqueado</Badge>;
  if (seller.must_change_password) return <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-400/30">Pendente</Badge>;
  return <Badge className="bg-success text-success-foreground">Activo</Badge>;
};

export default FornecedorVendedores;
