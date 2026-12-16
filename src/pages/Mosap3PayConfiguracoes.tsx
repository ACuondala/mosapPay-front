import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileText, Lock, RefreshCw } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { backofficeVendasApi } from "@/features/vendas/api";
import { FiltroFornecedor } from "@/features/vendas/FiltroFornecedor";

const anoActual = new Date().getFullYear();
const ANOS = Array.from({ length: anoActual - 2024 + 2 }, (_, i) => String(anoActual + 1 - i));
const TIPOS = ["FR", "FT", "NC", "RC", "RG"];

/**
 * Backoffice: séries de faturação registadas pelos fornecedores no portal.
 * Só consulta; registar e fechar séries faz-se no portal do fornecedor.
 */
const Mosap3PayConfiguracoes = () => {
  const [fornecedor, setFornecedor] = useState("all");
  const [tipo, setTipo] = useState("all");
  const [ano, setAno] = useState("all");
  const [estado, setEstado] = useState("all");

  const params = {
    supplier_id: fornecedor === "all" ? undefined : fornecedor,
    tipo: tipo === "all" ? undefined : tipo,
    ano: ano === "all" ? undefined : Number(ano),
    estado: estado === "all" ? undefined : estado,
  };
  const { data: series = [], isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["backoffice-series", params],
    queryFn: () => backofficeVendasApi.series(params),
  });

  const activas = series.filter((s) => s.status === "ativa").length;

  return (
    <div className="space-y-4">
      <PageHeader title="Configurações" description="Séries de facturação registadas pelos fornecedores" icon={FileText} />

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">Séries de Facturação Electrónica (AGT)</CardTitle>
              <CardDescription>
                Consulta das séries registadas pelos fornecedores no portal.
                {!isLoading && !isError && ` ${series.length} série(s) · ${activas} activa(s).`}
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Actualizar">
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <FiltroFornecedor value={fornecedor} onChange={setFornecedor} />
            <Select value={tipo} onValueChange={setTipo}>
              <SelectTrigger className="w-40" aria-label="Tipo de documento">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os tipos</SelectItem>
                {TIPOS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={ano} onValueChange={setAno}>
              <SelectTrigger className="w-32" aria-label="Ano fiscal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os anos</SelectItem>
                {ANOS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger className="w-36" aria-label="Estado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os estados</SelectItem>
                <SelectItem value="ativa">Activa</SelectItem>
                <SelectItem value="fechada">Fechada</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4">
              <LoadingState rows={5} />
            </div>
          ) : isError ? (
            <div className="p-4">
              <ErrorState onRetry={() => refetch()} description={(error as Error)?.message} />
            </div>
          ) : series.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={FileText} title="Nenhuma série" description="Os fornecedores registam as séries atribuídas pela AGT no portal." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fornecedor</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Código AGT</TableHead>
                    <TableHead>Ano</TableHead>
                    <TableHead>Estab.</TableHead>
                    <TableHead className="text-right">Docs emitidos</TableHead>
                    <TableHead>Intervalo</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {series.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="text-sm">
                        {s.supplier?.name ?? "—"}
                        {s.supplier?.nif && <span className="block text-xs text-muted-foreground">NIF {s.supplier.nif}</span>}
                      </TableCell>
                      <TableCell className="font-mono font-semibold">{s.document_type}</TableCell>
                      <TableCell className="font-mono text-xs">{s.series}</TableCell>
                      <TableCell>{s.fiscal_year}</TableCell>
                      <TableCell>{s.establishment}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.counter}</TableCell>
                      <TableCell className="text-xs tabular-nums text-muted-foreground">
                        {s.first_number || s.last_number ? `${s.first_number ?? 1}–${s.last_number ?? "∞"}` : "—"}
                      </TableCell>
                      <TableCell>
                        {s.status === "ativa" ? (
                          <Badge className="gap-1 border-success/30 bg-success/20 text-success">
                            <CheckCircle2 className="h-3 w-3" /> Activa
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" /> Fechada
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Mosap3PayConfiguracoes;
