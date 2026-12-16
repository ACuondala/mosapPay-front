import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import {
  AlertTriangle, CheckCircle2, Copy, Database, Download, FileWarning, History, Loader2,
  Phone, ShieldAlert, ShieldCheck, Trash2, Upload, Wand2, X,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/PageHeader";
import ListPager from "@/components/ListPager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { getErrorMessage, getFieldErrors } from "@/integrations/api/client";
import { lookupsApi } from "@/integrations/api/lookups";
import {
  provinceReviewsApi,
  type ApiProvinceReview,
  type PhoneStats,
} from "@/integrations/api/provinceReviews";

const fmt = (n: number) =>
  new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-AO") : "—");
const APPLY_WORD = "APLICAR";
const ECA_PAGE_SIZE = 20;

const PHONE_STAT_LABELS: [keyof PhoneStats, string][] = [
  ["total", "Total"],
  ["valid", "Válidos"],
  ["changed", "Corrigidos"],
  ["stripped_244", "Sem 244"],
  ["stripped_leading_zero", "Sem 0 inicial"],
  ["padded_or_trimmed", "Ajustados"],
  ["invalid_prefix", "Prefixo inválido"],
  ["too_short", "Curtos"],
  ["empty", "Vazios"],
];

/**
 * Revisão dos pagamentos Unitel Money por província. Os CSV são enviados à
 * API, que os lê, deteta duplicados (no mesmo envio ou já aplicados antes),
 * cruza os telefones com os agricultores e, ao aplicar, credita os saldos e
 * manda o resto para os telefones órfãos — uma só vez por revisão.
 */
const RevisaoProvincias = () => {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("incentives.update");
  const canApply = hasPermission("incentives.approve");
  const queryClient = useQueryClient();

  const [provinceId, setProvinceId] = useState<string>("");
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [review, setReview] = useState<ApiProvinceReview | null>(null);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyText, setApplyText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ApiProvinceReview | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [ecaPage, setEcaPage] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const provincesQuery = useQuery({ queryKey: ["lookup-provinces"], queryFn: lookupsApi.provinces, staleTime: 5 * 60_000 });
  const provinces = provincesQuery.data ?? [];

  const historyQuery = useQuery({
    queryKey: ["province-reviews", provinceId],
    queryFn: () => provinceReviewsApi.list({ province_id: provinceId || undefined }),
  });

  useEffect(() => {
    setConfirmed(new Set(review?.confirmed_duplicates ?? []));
  }, [review]);

  // Outra revisão aberta: volta à primeira página das ECAs.
  useEffect(() => {
    setEcaPage(1);
  }, [review?.id]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["province-reviews"] });

  const generate = useMutation({
    mutationFn: () => provinceReviewsApi.generate({ province_id: provinceId, files, notes: notes.trim() || undefined }),
    onMutate: () => setFileError(null),
    onSuccess: (r) => {
      setReview(r);
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success(`Revisão de ${r.province.name} gerada — nenhum saldo foi alterado.`);
      invalidate();
    },
    onError: (e) => {
      const fields = getFieldErrors(e);
      const fileMessages = Object.entries(fields).filter(([k]) => k.startsWith("files")).map(([, m]) => m);
      setFileError(fileMessages.length ? [...new Set(fileMessages)].join(" · ") : null);
      toast.error(fileMessages.length ? "Há ficheiros inválidos." : getErrorMessage(e));
    },
  });

  const saveDuplicates = useMutation({
    mutationFn: () => provinceReviewsApi.update(review!.id, { confirmed_duplicates: [...confirmed] }),
    onSuccess: (r) => {
      setReview(r);
      toast.success("Decisão sobre duplicados aplicada à revisão.");
      invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const apply = useMutation({
    mutationFn: () => provinceReviewsApi.apply(review!.id),
    onSuccess: ({ summary, review: r }) => {
      setReview(r);
      setApplyOpen(false);
      setApplyText("");
      toast.success(
        `Aplicado: ${summary.farmers_credited} agricultores creditados (${fmt(summary.credited_amount)} Kz) · ` +
          `${summary.orphan_phones} telefones órfãos, ${summary.auto_linked} associados automaticamente, ${summary.still_pending} pendentes.`,
        { duration: 12000 },
      );
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["orphan-phones"] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (r: ApiProvinceReview) => provinceReviewsApi.remove(r.id),
    onSuccess: (_, r) => {
      if (review?.id === r.id) setReview(null);
      setDeleteTarget(null);
      toast.success("Revisão eliminada.");
      invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const openReview = async (id: string) => {
    try {
      setReview(await provinceReviewsApi.show(id));
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  const onFiles = (list: FileList | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    setFiles((prev) => [...prev.filter((p) => !incoming.some((f) => f.name === p.name)), ...incoming]);
  };

  const payload = review?.payload;
  const applied = !!review?.applied_at;
  const duplicatesChanged =
    !!review && [...confirmed].sort().join("|") !== [...(review.confirmed_duplicates ?? [])].sort().join("|");
  const blocked = payload?.blocked_files ?? [];
  const includedFiles = payload?.files.filter((f) => f.included) ?? [];
  const canApplyNow = !!review && canApply && !applied && blocked.length === 0 && includedFiles.length > 0 && !duplicatesChanged;

  const ecaRows = payload?.eca_rows ?? [];
  const ecaLastPage = Math.max(1, Math.ceil(ecaRows.length / ECA_PAGE_SIZE));
  const ecaCurrent = Math.min(ecaPage, ecaLastPage);
  const ecaPageRows = ecaRows.slice((ecaCurrent - 1) * ECA_PAGE_SIZE, ecaCurrent * ECA_PAGE_SIZE);
  const ecaMeta = {
    current_page: ecaCurrent,
    last_page: ecaLastPage,
    per_page: ECA_PAGE_SIZE,
    total: ecaRows.length,
    from: ecaRows.length ? (ecaCurrent - 1) * ECA_PAGE_SIZE + 1 : null,
    to: Math.min(ecaCurrent * ECA_PAGE_SIZE, ecaRows.length) || null,
  };

  const exportXlsx = () => {
    if (!review || !payload) return;
    const wb = XLSX.utils.book_new();
    const eca = payload.eca_rows.map((r, i) => ({
      "#": i + 1, "ECA": r.eca, "Município": r.municipality ?? "", "Nº Agricultores": r.farmers,
      "Total Recebido (Kz)": r.received, "Total Gasto (Kz)": r.spent, "Saldo (Kz)": r.balance,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(eca), "Saldos por ECA");
    if (payload.diff_rows.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.diff_rows.map((d) => ({
        "Ficheiro": d.file, "Linhas pagas": d.rows, "Com agricultor": d.matched, "Valor (Kz)": d.matched_amount,
        "Órfãos": d.orphans, "Valor órfãos (Kz)": d.orphans_amount,
      }))), "Diff Unitel");
    }
    if (payload.duplicate_checks.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.duplicate_checks.map((d) => ({
        "Ficheiro A": d.file_a, "Ficheiro B": d.file_b, "Coincidências": d.matching, "Motivo": d.reason,
        "Incluído": review.confirmed_duplicates.includes(d.flagged_file) ? "Sim" : "Não",
      }))), "Duplicados");
    }
    if (payload.top_orphans.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.top_orphans.map((o, i) => ({
        "#": i + 1, "Telefone": o.phone, "Valor (Kz)": o.amount, "Ficheiros": o.files.join(" | "),
        "Já era órfão": o.already_orphan ? "Sim" : "Não",
      }))), "Top Órfãos");
    }
    const safe = review.province.name.replace(/\s+/g, "_").toLowerCase();
    XLSX.writeFile(wb, `revisao_${safe}_${review.generated_at.slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revisão por Província"
        description="Carregue os relatórios Unitel Money de uma província: saldos por ECA, deteção de duplicados e cruzamento dos telefones com os agricultores."
        icon={Wand2}
      />

      <Alert className={applied ? "border-success/40 bg-success/5" : "border-warning/40 bg-warning/5"}>
        {applied ? <ShieldCheck className="h-4 w-4 text-success" /> : <ShieldAlert className="h-4 w-4 text-warning" />}
        <AlertTitle className="text-sm">
          {applied ? "Revisão aplicada" : "Gerar uma revisão não altera nenhum saldo"}
        </AlertTitle>
        <AlertDescription className="text-xs">
          {applied
            ? `Aplicada por ${review?.applied_by ?? "—"} em ${fmtDate(review?.applied_at ?? null)}. Já não pode ser alterada nem aplicada de novo.`
            : "Os saldos dos agricultores e os telefones órfãos só mudam quando a revisão é aplicada (uma única vez, com confirmação)."}
        </AlertDescription>
      </Alert>

      {/* 1. Configuração */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Configuração</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Província a revisar</Label>
              <Select value={provinceId} onValueChange={(v) => { setProvinceId(v); setReview(null); }}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha uma província" />
                </SelectTrigger>
                <SelectContent className="max-h-[320px]">
                  {provinces.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Relatórios CSV Unitel Money (opcional)</Label>
              <div className="flex items-center gap-2">
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  onChange={(e) => onFiles(e.target.files)}
                  disabled={!canEdit}
                />
                <Upload className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Colunas esperadas: telefone (Credit Msisdn), valor (Amount), estado (Status), TransactionID e Bulk Plan ID.
                Sem ficheiros, a revisão mostra só os saldos por ECA.
              </p>
            </div>
          </div>

          {files.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {files.map((f) => (
                <Badge key={f.name} variant="secondary" className="gap-1">
                  {f.name}
                  <button type="button" aria-label={`Remover ${f.name}`} onClick={() => setFiles((prev) => prev.filter((p) => p !== f))}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          {fileError && (
            <Alert variant="destructive">
              <FileWarning className="h-4 w-4" />
              <AlertTitle className="text-sm">Ficheiros inválidos</AlertTitle>
              <AlertDescription className="text-xs">{fileError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label>Notas (opcional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} disabled={!canEdit} />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => generate.mutate()} disabled={!provinceId || !canEdit || generate.isPending}>
              {generate.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wand2 className="h-4 w-4 mr-2" />}
              Gerar revisão
            </Button>
            {!canEdit && <span className="text-xs text-muted-foreground self-center">Sem permissão para gerar revisões.</span>}
          </div>
        </CardContent>
      </Card>

      {/* Histórico */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4" /> Revisões guardadas {provinceId ? "desta província" : ""}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {historyQuery.isLoading ? (
            <div className="p-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : (historyQuery.data?.data ?? []).length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground text-center">Ainda não há revisões.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Gerada</TableHead>
                  <TableHead>Província</TableHead>
                  <TableHead>Ficheiros</TableHead>
                  <TableHead className="text-right">Com agricultor</TableHead>
                  <TableHead className="text-right">Órfãos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(historyQuery.data?.data ?? []).map((h) => (
                  <TableRow key={h.id} className={review?.id === h.id ? "bg-muted/50" : undefined}>
                    <TableCell className="text-xs whitespace-nowrap">
                      {fmtDate(h.generated_at)}
                      <div className="text-muted-foreground">{h.generated_by ?? "—"}</div>
                    </TableCell>
                    <TableCell>{h.province.name}</TableCell>
                    <TableCell className="text-xs max-w-[220px] truncate">{h.files.map((f) => f.name).join(", ") || "—"}</TableCell>
                    <TableCell className="text-right text-xs">{h.matched_count} · {fmt(h.total_matched_amount)} Kz</TableCell>
                    <TableCell className="text-right text-xs">{h.orphan_count} · {fmt(h.total_orphan_amount)} Kz</TableCell>
                    <TableCell>
                      {h.applied_at ? (
                        <Badge variant="outline" className="border-success/40 text-success">Aplicada</Badge>
                      ) : (
                        <Badge variant="outline" className="border-warning/40 text-warning">Por aplicar</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => openReview(h.id)}>Abrir</Button>
                      {canEdit && !h.applied_at && (
                        <Button size="icon" variant="ghost" title="Eliminar" onClick={() => setDeleteTarget(h)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {review && payload && (
        <>
          {/* 2. Resumo */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-base">2. Revisão de {review.province.name} · {fmtDate(review.generated_at)}</CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={exportXlsx}>
                  <Download className="h-4 w-4 mr-2" /> Exportar XLSX
                </Button>
                {canApply && !applied && (
                  <Button size="sm" onClick={() => setApplyOpen(true)} disabled={!canApplyNow}>
                    <Database className="h-4 w-4 mr-2" /> Aplicar à base de dados
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Agricultores na província" value={payload.totals.farmers.toLocaleString("pt-AO")} hint={`Saldo ${fmt(payload.totals.balance)} Kz`} />
                <Stat label="Total nos CSV incluídos" value={`${fmt(review.total_csv_amount)} Kz`} hint={`${includedFiles.length} ficheiro(s)`} />
                <Stat label="Pagamentos com agricultor" value={review.matched_count.toLocaleString("pt-AO")} hint={`${fmt(review.total_matched_amount)} Kz`} tone="success" />
                <Stat label="Pagamentos órfãos" value={review.orphan_count.toLocaleString("pt-AO")} hint={`${fmt(review.total_orphan_amount)} Kz · ${payload.totals.orphan_phones} telefones`} tone="warning" />
              </div>

              {applied && review.applied_summary && (
                <Alert className="border-success/40 bg-success/5">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  <AlertTitle className="text-sm">Resultado da aplicação</AlertTitle>
                  <AlertDescription className="text-xs space-y-1">
                    <div>
                      {review.applied_summary.farmers_credited} agricultores creditados ({fmt(review.applied_summary.credited_amount)} Kz).
                    </div>
                    <div>
                      {review.applied_summary.orphan_phones} telefones órfãos ({fmt(review.applied_summary.orphan_amount)} Kz):{" "}
                      {review.applied_summary.auto_linked} associados automaticamente, {review.applied_summary.still_pending} pendentes
                      {review.applied_summary.ambiguous ? `, ${review.applied_summary.ambiguous} ambíguos` : ""}.{" "}
                      <Link to="/telefones-orfaos" className="underline">Ver telefones órfãos</Link>
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              {!applied && blocked.length > 0 && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle className="text-sm">Duplicados por decidir</AlertTitle>
                  <AlertDescription className="text-xs">
                    {blocked.join(", ")} {blocked.length > 1 ? "estão marcados" : "está marcado"} como duplicado. Confirme
                    em baixo se deve ser incluído, ou gere a revisão de novo sem esse ficheiro.
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Ficheiros */}
          {payload.files.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Ficheiros ({payload.files.length})</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ficheiro</TableHead>
                      <TableHead>Bulk Plan</TableHead>
                      <TableHead className="text-right">Linhas</TableHead>
                      <TableHead className="text-right">Pagas</TableHead>
                      <TableHead className="text-right">Total (Kz)</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payload.files.map((f) => (
                      <TableRow key={f.name}>
                        <TableCell className="text-sm">
                          {f.name}
                          {f.issues.filter((i) => i.level === "warning").map((i) => (
                            <div key={i.field} className="text-[11px] text-warning">{i.message}</div>
                          ))}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{f.bulk_plan_id ?? "—"}</TableCell>
                        <TableCell className="text-right">{f.row_count}</TableCell>
                        <TableCell className="text-right">{f.success_count}</TableCell>
                        <TableCell className="text-right">{fmt(f.total_amount)}</TableCell>
                        <TableCell>
                          {f.included ? (
                            <Badge variant="outline" className="border-success/40 text-success">Incluído</Badge>
                          ) : (
                            <Badge variant="outline" className="border-destructive/40 text-destructive">Excluído (duplicado)</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Duplicados */}
          {payload.duplicate_checks.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base flex items-center gap-2">
                  <Copy className="h-4 w-4" /> Possíveis duplicados ({payload.duplicate_checks.length})
                </CardTitle>
                {canEdit && !applied && (
                  <Button size="sm" variant="outline" disabled={!duplicatesChanged || saveDuplicates.isPending} onClick={() => saveDuplicates.mutate()}>
                    {saveDuplicates.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Recalcular com esta decisão
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {payload.duplicate_checks.map((d) => (
                  <div key={`${d.kind}-${d.file_a}-${d.file_b}`} className="flex items-start gap-3 rounded-md border p-3">
                    <Checkbox
                      id={`dup-${d.file_b}-${d.kind}`}
                      checked={confirmed.has(d.flagged_file)}
                      disabled={!canEdit || applied}
                      onCheckedChange={(v) =>
                        setConfirmed((prev) => {
                          const next = new Set(prev);
                          if (v) next.add(d.flagged_file);
                          else next.delete(d.flagged_file);
                          return next;
                        })
                      }
                    />
                    <label htmlFor={`dup-${d.file_b}-${d.kind}`} className="text-sm space-y-0.5 cursor-pointer">
                      <div className="font-medium">
                        {d.file_b} <span className="text-muted-foreground font-normal">vs {d.file_a}</span>
                        {d.kind === "already_applied" && (
                          <Badge variant="outline" className="ml-2 border-destructive/40 text-destructive">Já aplicado</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">{d.reason}</div>
                      <div className="text-xs">Marque para incluir mesmo assim o {d.flagged_file}.</div>
                    </label>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Diff */}
          {payload.diff_rows.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Telefones vs agricultores (ficheiros incluídos)</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ficheiro</TableHead>
                      <TableHead className="text-right">Pagas</TableHead>
                      <TableHead className="text-right">Com agricultor</TableHead>
                      <TableHead className="text-right">Valor (Kz)</TableHead>
                      <TableHead className="text-right">Órfãos</TableHead>
                      <TableHead className="text-right">Valor órfãos (Kz)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payload.diff_rows.map((d) => (
                      <TableRow key={d.file}>
                        <TableCell className="text-sm">{d.file}</TableCell>
                        <TableCell className="text-right">{d.rows}</TableCell>
                        <TableCell className="text-right text-success">{d.matched}</TableCell>
                        <TableCell className="text-right">{fmt(d.matched_amount)}</TableCell>
                        <TableCell className="text-right text-warning">{d.orphans}</TableCell>
                        <TableCell className="text-right">{fmt(d.orphans_amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {payload.totals.ambiguous_rows > 0 && (
                  <p className="p-3 text-xs text-warning border-t">
                    {payload.totals.ambiguous_rows} pagamento(s) para telefones partilhados por mais de um agricultor ficam como órfãos.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Normalização de telefones */}
          {payload.files.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Phone className="h-4 w-4" /> Normalização de telefones</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Origem</TableHead>
                      {PHONE_STAT_LABELS.map(([, label]) => <TableHead key={label} className="text-right">{label}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {([["CSV", payload.phone_stats.csv], ["Agricultores", payload.phone_stats.farmers]] as const).map(([name, stats]) => (
                      <TableRow key={name}>
                        <TableCell className="font-medium">{name}</TableCell>
                        {PHONE_STAT_LABELS.map(([key]) => <TableCell key={key} className="text-right">{stats[key]}</TableCell>)}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Saldos por ECA */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Saldos por ECA ({payload.eca_rows.length})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ECA</TableHead>
                    <TableHead>Município</TableHead>
                    <TableHead className="text-right">Agricultores</TableHead>
                    <TableHead className="text-right">Recebido (Kz)</TableHead>
                    <TableHead className="text-right">Gasto (Kz)</TableHead>
                    <TableHead className="text-right">Saldo (Kz)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ecaPageRows.map((r) => (
                    <TableRow key={`${r.eca}-${r.municipality}`}>
                      <TableCell>{r.eca}</TableCell>
                      <TableCell className="text-muted-foreground">{r.municipality ?? "—"}</TableCell>
                      <TableCell className="text-right">{r.farmers}</TableCell>
                      <TableCell className="text-right">{fmt(r.received)}</TableCell>
                      <TableCell className="text-right">{fmt(r.spent)}</TableCell>
                      <TableCell className="text-right font-medium">{fmt(r.balance)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="font-semibold">
                    <TableCell>Total (todas as ECAs)</TableCell>
                    <TableCell />
                    <TableCell className="text-right">{payload.totals.farmers}</TableCell>
                    <TableCell className="text-right">{fmt(payload.totals.received)}</TableCell>
                    <TableCell className="text-right">{fmt(payload.totals.spent)}</TableCell>
                    <TableCell className="text-right">{fmt(payload.totals.balance)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
              {ecaLastPage > 1 && <ListPager meta={ecaMeta} onPageChange={setEcaPage} />}
            </CardContent>
          </Card>

          {/* Top órfãos */}
          {payload.top_orphans.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Maiores pagamentos sem agricultor ({payload.top_orphans.length})</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Telefone</TableHead>
                      <TableHead className="text-right">Valor (Kz)</TableHead>
                      <TableHead>Ficheiros</TableHead>
                      <TableHead>Já era órfão</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payload.top_orphans.map((o) => (
                      <TableRow key={o.phone}>
                        <TableCell className="font-mono">{o.phone}</TableCell>
                        <TableCell className="text-right">{fmt(o.amount)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{o.files.join(", ")}</TableCell>
                        <TableCell>{o.already_orphan ? "Sim" : "Não"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Confirmar aplicação */}
      <AlertDialog open={applyOpen} onOpenChange={(o) => { setApplyOpen(o); if (!o) setApplyText(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Database className="h-5 w-5" /> Aplicar a revisão de {review?.province.name}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Vai creditar <strong>{fmt(review?.total_matched_amount ?? 0)} Kz</strong> a {review?.matched_count} pagamentos com
                  agricultor e enviar <strong>{fmt(review?.total_orphan_amount ?? 0)} Kz</strong> para os telefones órfãos.
                </p>
                <p>Só pode ser feito uma vez. Escreva <strong>{APPLY_WORD}</strong> para confirmar.</p>
                <Input value={applyText} onChange={(e) => setApplyText(e.target.value)} placeholder={APPLY_WORD} autoFocus />
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={apply.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={applyText.trim().toUpperCase() !== APPLY_WORD || apply.isPending}
              onClick={(e) => { e.preventDefault(); apply.mutate(); }}
            >
              {apply.isPending ? "A aplicar…" : "Aplicar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar esta revisão?</AlertDialogTitle>
            <AlertDialogDescription>
              A revisão de {deleteTarget?.province.name} ({fmtDate(deleteTarget?.generated_at ?? null)}) e os CSV guardados são apagados.
              Nenhum saldo é alterado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (deleteTarget) remove.mutate(deleteTarget); }}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "success" | "warning" }) {
  const toneClass = tone === "success" ? "border-success/30" : tone === "warning" ? "border-warning/30" : "";
  return (
    <div className={`rounded-lg border p-3 ${toneClass}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-bold mt-1">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export default RevisaoProvincias;
