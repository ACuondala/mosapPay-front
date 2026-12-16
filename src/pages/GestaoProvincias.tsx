import { useState } from "react";
import { MapPin, Search, School, ChevronRight, Plus, Trash2, Edit2, X, Building, Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { getErrorMessage } from "@/integrations/api/client";
import {
  fetchProvincesExport,
  useProvinceDetails,
  useProvinceMutations,
  useProvincesOverview,
  type ProvinceOverview,
} from "@/hooks/useProvincesData";

const fmt = (n: number) => n.toLocaleString("pt-AO");
const EMPTY_ECA = { name: "", municipality_id: "", village: "", technician: "", phone: "" };
const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Gestão de Províncias: contagens e listas vêm da API (/provinces/management);
 * a criação/alteração de municípios e ECAs é validada e auditada na API.
 */
const GestaoProvincias = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProvinceOverview | null>(null);
  const [newMunicipio, setNewMunicipio] = useState("");
  const [editingMunicipio, setEditingMunicipio] = useState<{ id: string; value: string } | null>(null);
  const [showEcaDialog, setShowEcaDialog] = useState(false);
  const [ecaForm, setEcaForm] = useState(EMPTY_ECA);
  const [exporting, setExporting] = useState(false);

  const overview = useProvincesOverview();
  const details = useProvinceDetails(selected?.id ?? null);
  const { addMunicipality, renameMunicipality, deleteMunicipality, addEca } = useProvinceMutations();

  const provinces = overview.data?.data ?? [];
  const totals = overview.data?.totals;
  const canManage = overview.data?.meta.can_manage ?? false;
  const municipalities = details.data?.municipalities ?? [];
  const ecas = details.data?.ecas ?? [];

  const q = search.trim().toLowerCase();
  const filtered = provinces.filter(
    (p) => !q || p.name.toLowerCase().includes(q) || (p.capital ?? "").toLowerCase().includes(q),
  );

  const fail = (title: string, e: unknown) => toast({ title, description: getErrorMessage(e), variant: "destructive" });

  const handleAddMunicipio = async () => {
    if (!selected || !newMunicipio.trim()) return;
    try {
      await addMunicipality.mutateAsync({ province_id: selected.id, name: newMunicipio.trim() });
      toast({ title: "Município adicionado", description: `${newMunicipio.trim()} foi adicionado a ${selected.name}.` });
      setNewMunicipio("");
    } catch (e) {
      fail("Não foi possível adicionar o município", e);
    }
  };

  const handleRemoveMunicipio = async (id: string, name: string) => {
    try {
      await deleteMunicipality.mutateAsync(id);
      toast({ title: "Município removido", description: `${name} foi removido.` });
    } catch (e) {
      fail("Não foi possível remover o município", e);
    }
  };

  const handleSaveEditMunicipio = async () => {
    if (!editingMunicipio || !editingMunicipio.value.trim()) return;
    try {
      await renameMunicipality.mutateAsync({ id: editingMunicipio.id, name: editingMunicipio.value.trim() });
      setEditingMunicipio(null);
      toast({ title: "Município actualizado" });
    } catch (e) {
      fail("Não foi possível actualizar o município", e);
    }
  };

  const handleAddEca = async () => {
    if (!ecaForm.name.trim() || !ecaForm.municipality_id) return;
    try {
      await addEca.mutateAsync({
        municipality_id: ecaForm.municipality_id,
        name: ecaForm.name.trim(),
        village: ecaForm.village || undefined,
        technician: ecaForm.technician || undefined,
        technician_phone: ecaForm.phone || undefined,
      });
      toast({ title: "ECA registada", description: `${ecaForm.name.trim()} foi adicionada com sucesso.` });
      setShowEcaDialog(false);
      setEcaForm(EMPTY_ECA);
    } catch (e) {
      fail("Não foi possível registar a ECA", e);
    }
  };

  // Exportações: os dados vêm da API; aqui só se formata o ficheiro.
  const downloadFile = (content: string, filename: string) => {
    const blob = new Blob(["﻿" + content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const withExport = async (fn: (data: Awaited<ReturnType<typeof fetchProvincesExport>>) => void) => {
    setExporting(true);
    try {
      fn(await fetchProvincesExport());
    } catch (e) {
      fail("Não foi possível exportar", e);
    } finally {
      setExporting(false);
    }
  };

  const csv = (v: unknown) => String(v ?? "").replace(/;/g, ",");

  const exportMunicipiosCSV = () =>
    withExport(({ municipalities }) => {
      const rows = municipalities.map((m) => [m.province, m.name, m.ecas_count, m.farmers_count].map(csv).join(";"));
      downloadFile(["Província;Município;ECAs;Produtores", ...rows].join("\n"), "municipios.csv");
      toast({ title: "Exportado", description: "Lista de municípios exportada em CSV." });
    });

  const exportEcasCSV = () =>
    withExport(({ ecas }) => {
      const rows = ecas.map((e) =>
        [e.province, e.municipality, e.name, e.technician, e.technician_phone, e.farmers_count, e.status].map(csv).join(";"),
      );
      downloadFile(["Província;Município;ECA;Técnico;Telefone;Produtores;Estado", ...rows].join("\n"), "ecas.csv");
      toast({ title: "Exportado", description: "Lista de ECAs exportada em CSV." });
    });

  const exportPDF = () =>
    withExport(({ municipalities, ecas }) => {
      const printWindow = window.open("", "_blank");
      if (!printWindow) return;
      const mRows = municipalities
        .map((m) => `<tr><td>${escapeHtml(m.province)}</td><td>${escapeHtml(m.name)}</td><td>${m.ecas_count}</td><td>${m.farmers_count}</td></tr>`)
        .join("");
      const eRows = ecas
        .map(
          (e) =>
            `<tr><td>${escapeHtml(e.province)}</td><td>${escapeHtml(e.municipality)}</td><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.technician)}</td><td>${e.farmers_count}</td><td>${escapeHtml(e.status)}</td></tr>`,
        )
        .join("");
      printWindow.document.write(`<!DOCTYPE html><html><head><title>MOSAP3 — Projecto Mosap3</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #1a1a1a; }
          h1 { font-size: 18px; margin-bottom: 4px; }
          h2 { font-size: 14px; margin-top: 24px; margin-bottom: 8px; color: #2d6a2e; }
          p.sub { font-size: 11px; color: #666; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 16px; }
          th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
          th { background: #2d6a2e; color: white; font-weight: 600; }
          tr:nth-child(even) { background: #f9f9f9; }
          @media print { body { padding: 0; } }
        </style></head><body>
        <h1>MOSAP3 — Projecto Mosap3</h1>
        <p class="sub">Exportado em ${new Date().toLocaleDateString("pt-AO")}</p>
        <h2>Municípios (${municipalities.length})</h2>
        <table><thead><tr><th>Província</th><th>Município</th><th>ECAs</th><th>Produtores</th></tr></thead><tbody>${mRows}</tbody></table>
        <h2>Escolas de Campo — ECAs (${ecas.length})</h2>
        <table><thead><tr><th>Província</th><th>Município</th><th>ECA</th><th>Técnico</th><th>Produtores</th><th>Estado</th></tr></thead><tbody>${eRows}</tbody></table>
        </body></html>`);
      printWindow.document.close();
      printWindow.print();
      toast({ title: "PDF gerado", description: "Use a opção 'Guardar como PDF' na janela de impressão." });
    });

  if (overview.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (overview.error) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-sm text-destructive">{getErrorMessage(overview.error)}</p>
        <Button variant="outline" size="sm" onClick={() => overview.refetch()}>Tentar novamente</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Gestão de Províncias</h1>
          <p className="text-muted-foreground text-sm mt-1">Visão geral das províncias, municípios e cobertura do programa</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => overview.refetch()} disabled={overview.isFetching}>
            {overview.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Actualizar contagens
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportMunicipiosCSV} disabled={exporting}>
            <Download className="h-3.5 w-3.5" />
            Municípios CSV
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportEcasCSV} disabled={exporting}>
            <Download className="h-3.5 w-3.5" />
            ECAs CSV
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportPDF} disabled={exporting}>
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            Exportar PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ["Províncias", totals?.provinces ?? 0],
          ["Municípios", totals?.municipalities ?? 0],
          ["Escolas de Campo (ECAs)", totals?.ecas ?? 0],
          ["Produtores", totals?.farmers ?? 0],
        ].map(([label, value]) => (
          <Card key={label} className="p-4 text-center">
            <p className="text-2xl font-bold text-primary">{fmt(Number(value))}</p>
            <p className="text-xs text-muted-foreground mt-1">{label}</p>
          </Card>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Pesquisar província ou capital..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((prov) => (
          <Card key={prov.id} className="p-4 hover:shadow-md transition-shadow cursor-pointer group" onClick={() => setSelected(prov)}>
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                  <MapPin className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm">{prov.name}</h3>
                  <p className="text-xs text-muted-foreground">Capital: {prov.capital ?? "—"}</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3">
              {[
                [prov.municipalities_count, "Municípios"],
                [prov.ecas_count, "ECAs"],
                [prov.farmers_count, "Produtores"],
              ].map(([v, l]) => (
                <div key={l} className="text-center bg-muted/50 rounded-md py-2">
                  <p className="text-sm font-bold">{fmt(Number(v))}</p>
                  <p className="text-[10px] text-muted-foreground">{l}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1">
              {prov.municipality_names.slice(0, 4).map((name) => (
                <Badge key={name} variant="secondary" className="text-[10px] px-1.5 py-0">{name}</Badge>
              ))}
              {prov.municipality_names.length > 4 && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">+{prov.municipality_names.length - 4}</Badge>
              )}
            </div>
          </Card>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <MapPin className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm">Nenhuma província encontrada para "{search}"</p>
        </div>
      )}

      {/* Detalhe da província */}
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-primary" />
                  {selected.name}
                </DialogTitle>
                <DialogDescription>
                  Capital: {selected.capital ?? "—"} • {fmt(selected.farmers_count)} produtores
                  {details.data && details.data.farmers_without_eca > 0 && ` • ${fmt(details.data.farmers_without_eca)} sem ECA`}
                </DialogDescription>
              </DialogHeader>

              {details.isLoading ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> A carregar…
                </div>
              ) : details.error ? (
                <p className="text-sm text-destructive py-6">{getErrorMessage(details.error)}</p>
              ) : (
                <>
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Building className="h-4 w-4 text-primary" />
                      Municípios ({municipalities.length})
                    </h3>
                    <Separator />
                    <div className="space-y-1.5">
                      {municipalities.map((m) => (
                        <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded-md bg-muted/40 group/item">
                          {editingMunicipio?.id === m.id ? (
                            <div className="flex items-center gap-2 flex-1">
                              <Input
                                value={editingMunicipio.value}
                                onChange={(e) => setEditingMunicipio({ id: m.id, value: e.target.value })}
                                className="h-7 text-sm"
                                autoFocus
                                onKeyDown={(e) => e.key === "Enter" && handleSaveEditMunicipio()}
                              />
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={handleSaveEditMunicipio} disabled={renameMunicipality.isPending}>
                                Guardar
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditingMunicipio(null)} aria-label="Cancelar">
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <>
                              <span className="text-sm">
                                {m.name}
                                <span className="text-xs text-muted-foreground ml-2">
                                  {m.ecas_count} ECA(s) • {fmt(m.farmers_count)} produtores
                                </span>
                              </span>
                              {canManage && (
                                <div className="flex gap-1 opacity-0 group-hover/item:opacity-100 transition-opacity">
                                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Editar ${m.name}`}
                                    onClick={() => setEditingMunicipio({ id: m.id, value: m.name })}>
                                    <Edit2 className="h-3 w-3" />
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive" aria-label={`Remover ${m.name}`}
                                    onClick={() => handleRemoveMunicipio(m.id, m.name)} disabled={deleteMunicipality.isPending}>
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                    </div>

                    {canManage && (
                      <div className="flex gap-2">
                        <Input placeholder="Novo município..." value={newMunicipio} onChange={(e) => setNewMunicipio(e.target.value)}
                          className="h-8 text-sm" onKeyDown={(e) => e.key === "Enter" && handleAddMunicipio()} />
                        <Button size="sm" className="h-8 gap-1" onClick={handleAddMunicipio} disabled={!newMunicipio.trim() || addMunicipality.isPending}>
                          <Plus className="h-3 w-3" />
                          Adicionar
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 mt-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold flex items-center gap-2">
                        <School className="h-4 w-4 text-primary" />
                        Escolas de Campo — ECAs ({ecas.length})
                      </h3>
                      {canManage && (
                        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setShowEcaDialog(true)}>
                          <Plus className="h-3 w-3" />
                          Nova ECA
                        </Button>
                      )}
                    </div>
                    <Separator />

                    {ecas.length > 0 ? (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs">Nome</TableHead>
                            <TableHead className="text-xs">Município</TableHead>
                            <TableHead className="text-xs">Técnico</TableHead>
                            <TableHead className="text-xs text-center">Produtores</TableHead>
                            <TableHead className="text-xs text-center">Estado</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {ecas.map((s) => (
                            <TableRow key={s.id}>
                              <TableCell className="text-sm font-medium">{s.name}</TableCell>
                              <TableCell className="text-sm">{s.municipality ?? ""}</TableCell>
                              <TableCell className="text-sm">{s.technician ?? ""}</TableCell>
                              <TableCell className="text-sm text-center">{fmt(s.farmers_count)}</TableCell>
                              <TableCell className="text-center">
                                <Badge variant={s.status === "active" ? "default" : "secondary"} className="text-[10px]">
                                  {s.status === "active" ? "Ativa" : "Inativa"}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    ) : (
                      <p className="text-sm text-muted-foreground text-center py-4">Nenhuma ECA registada nesta província.</p>
                    )}
                  </div>
                </>
              )}

              <DialogFooter className="mt-4">
                <Button variant="outline" onClick={() => navigate(`/escolas/provincia/${selected.slug}`)} disabled={!selected.slug}>
                  Ver Página da Província
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Nova ECA */}
      <Dialog open={showEcaDialog} onOpenChange={setShowEcaDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Escola de Campo (ECA)</DialogTitle>
            <DialogDescription>Registar uma nova ECA em {selected?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Nome da ECA *</Label>
              <Input value={ecaForm.name} onChange={(e) => setEcaForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ex: EC Caimbambo" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Município *</Label>
              <Select value={ecaForm.municipality_id} onValueChange={(v) => setEcaForm((f) => ({ ...f, municipality_id: v }))}>
                <SelectTrigger><SelectValue placeholder="Seleccionar município" /></SelectTrigger>
                <SelectContent>
                  {municipalities.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Aldeia / Localidade</Label>
              <Input value={ecaForm.village} onChange={(e) => setEcaForm((f) => ({ ...f, village: e.target.value }))} placeholder="Ex: Aldeia Saca" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Técnico Responsável</Label>
                <Input value={ecaForm.technician} onChange={(e) => setEcaForm((f) => ({ ...f, technician: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Telefone</Label>
                <Input value={ecaForm.phone} onChange={(e) => setEcaForm((f) => ({ ...f, phone: e.target.value }))} placeholder="9XX XXX XXX" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEcaDialog(false)}>Cancelar</Button>
            <Button onClick={handleAddEca} disabled={!ecaForm.name.trim() || !ecaForm.municipality_id || addEca.isPending}>
              Registar ECA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default GestaoProvincias;
