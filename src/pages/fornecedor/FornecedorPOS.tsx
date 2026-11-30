import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "@/integrations/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Monitor, Pencil } from "lucide-react";
import { toast } from "sonner";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";

interface StoreOption {
  id: string;
  name: string;
  status: string;
}

const FornecedorPOS = () => {
  const { supplier } = useOutletContext<{ supplier: { id: string } }>();
  const [terminals, setTerminals] = useState<any[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ pos_code: "", label: "", store_id: "" });

  const load = async () => {
    setLoading(true);
    setError(null);
    const [terminalsRes, storesRes] = await Promise.all([
      api.get<{ data: any[] }>("/supplier-po", { supplier_id: supplier.id, order_by: "created_at", order_dir: "asc" }).catch((e) => { setError(e); return null; }),
      api.get<{ data: StoreOption[] }>("/supplier-store", { supplier_id: supplier.id, order_by: "name", per_page: 999 }).catch(() => null),
    ]);
    if (terminalsRes) setTerminals(terminalsRes.data || []);
    setStores(storesRes?.data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [supplier.id]);

  const openNew = () => {
    setEditing(null);
    const code = `POS-${supplier.id.slice(0, 4).toUpperCase()}-${String(terminals.length + 1).padStart(3, "0")}`;
    setForm({ pos_code: code, label: "", store_id: "" });
    setDialogOpen(true);
  };

  const openEdit = (t: any) => {
    setEditing(t);
    setForm({
      pos_code: t.pos_code,
      label: t.label || "",
      store_id: t.store_id || "",
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.store_id) { toast.error("Seleccione a loja deste terminal"); return; }
    const payload = { supplier_id: supplier.id, pos_code: form.pos_code, store_id: form.store_id, label: form.label || null };
    try {
      if (editing) {
        await api.patch("/supplier-po/" + editing.id, payload);
        toast.success("Terminal actualizado");
      } else {
        // Novo terminal criado pelo fornecedor aguarda validação do administrador.
        await api.post("/supplier-po", { ...payload, status: "Pendente" });
        toast.success("Terminal criado. Aguarda validação do administrador para ficar activo.");
      }
      setDialogOpen(false);
      load();
    } catch (e: any) {
      toast.error("Erro ao guardar: " + (e.message || "tente novamente"));
    }
  };

  // O fornecedor pode ligar/desligar um terminal já validado, mas não pode
  // auto-aprovar um terminal "Pendente" — isso cabe ao administrador.
  const toggleStatus = async (t: any) => {
    if (t.status === "Pendente") {
      toast.info("Este terminal ainda aguarda validação do administrador.");
      return;
    }
    const next = t.status === "Ativo" ? "Inativo" : "Ativo";
    try {
      await api.patch("/supplier-po/" + t.id, { status: next });
      toast.success(`Terminal ${next === "Ativo" ? "activado" : "desactivado"}`);
      load();
    } catch (e: any) {
      toast.error("Erro ao alterar estado: " + (e.message || "tente novamente"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-heading font-bold flex items-center gap-2"><Monitor className="h-5 w-5 text-primary" /> Terminais POS</h1>
          <p className="text-sm text-muted-foreground mt-1">Gira os seus terminais POS.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={openNew}><Plus className="h-4 w-4 mr-1" /> Novo Terminal</Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingState rows={5} />
          ) : error ? (
            <ErrorState onRetry={load} />
          ) : terminals.length === 0 ? (
            <EmptyState
              icon={Monitor}
              title="Nenhum terminal registado"
              description="Crie um terminal POS para começar a registar vendas."
              action={{ label: "Criar primeiro terminal", onClick: openNew }}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Etiqueta</TableHead>
                    <TableHead>Loja</TableHead>
                    <TableHead>Operador</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {terminals.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-mono text-sm">{t.pos_code}</TableCell>
                      <TableCell>{t.label || "—"}</TableCell>
                      <TableCell>{t.store_name || <span className="text-destructive">Sem loja</span>}</TableCell>
                      <TableCell>{t.operator_name || "—"}</TableCell>
                      <TableCell>
                        <Badge
                          variant={t.status === "Ativo" ? "default" : "outline"}
                          className={`cursor-pointer ${t.status === "Pendente" ? "bg-amber-500/15 text-amber-700 border-amber-200 dark:text-amber-400" : ""}`}
                          title={t.status === "Pendente" ? "Aguarda validação do administrador" : "Clique para alternar Ativo/Inativo"}
                          onClick={() => toggleStatus(t)}
                        >
                          {t.status || "—"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(t)}><Pencil className="h-3 w-3" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Editar Terminal" : "Novo Terminal"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Código POS</Label><Input value={form.pos_code} readOnly className="bg-muted" /></div>
            <div><Label>Etiqueta</Label><Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Ex: Caixa 1" /></div>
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
                {stores.length === 0 ? "Crie primeiro uma loja em \"Lojas\"." : "Todo terminal pertence a uma loja."}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleSave}>{editing ? "Guardar" : "Criar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default FornecedorPOS;
