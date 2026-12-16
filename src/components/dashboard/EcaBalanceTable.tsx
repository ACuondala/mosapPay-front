import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Download, School, ArrowUpDown } from "lucide-react";
import * as XLSX from "xlsx";
import { formatKz } from "@/lib/numberFormat";
import { dashboardApi, type EcaBalanceRow } from "@/integrations/api/dashboard";

const fmt = (n: number) => formatKz(n, false);
const NO_ECA = "(sem ECA)";

type SortKey = "eca" | "farmers" | "received" | "spent" | "balance";

interface Props {
  /** Províncias com agricultores visíveis (vêm do painel). */
  provinces: { id: string; name: string }[];
}

/**
 * Saldos por ECA de uma província: a API agrupa e soma
 * (GET /dashboard/eca-balances); aqui só se filtra, ordena e exporta.
 */
const EcaBalanceTable = ({ provinces }: Props) => {
  const [selected, setSelected] = useState<string>();
  const provinceId = selected ?? provinces[0]?.id;
  const provinceName = provinces.find((p) => p.id === provinceId)?.name ?? "";
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("farmers");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard", "eca-balances", provinceId],
    queryFn: () => dashboardApi.ecaBalances(provinceId!),
    enabled: !!provinceId,
    staleTime: 60 * 1000,
  });

  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const label = (r: EcaBalanceRow) => r.eca ?? NO_ECA;
    const list = q
      ? rows.filter((r) => label(r).toLowerCase().includes(q) || (r.municipality ?? "").toLowerCase().includes(q))
      : rows;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) =>
      sortKey === "eca" ? label(a).localeCompare(label(b), "pt") * dir : (a[sortKey] - b[sortKey]) * dir,
    );
  }, [rows, search, sortKey, sortDir]);

  const totals = useMemo(
    () => filteredSorted.reduce(
      (acc, r) => ({
        farmers: acc.farmers + r.farmers,
        received: acc.received + r.received,
        spent: acc.spent + r.spent,
        balance: acc.balance + r.balance,
      }),
      { farmers: 0, received: 0, spent: 0, balance: 0 },
    ),
    [filteredSorted],
  );

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "eca" ? "asc" : "desc");
    }
  };

  const exportXlsx = () => {
    const data: Record<string, string | number>[] = filteredSorted.map((r, i) => ({
      "#": i + 1,
      "ECA": r.eca ?? NO_ECA,
      "Município": r.municipality ?? "",
      "Nº Agricultores": r.farmers,
      "Total Recebido (Kz)": r.received,
      "Total Gasto (Kz)": r.spent,
      "Saldo (Kz)": r.balance,
    }));
    data.push({
      "#": "",
      "ECA": "TOTAL",
      "Município": "",
      "Nº Agricultores": totals.farmers,
      "Total Recebido (Kz)": Number(totals.received.toFixed(2)),
      "Total Gasto (Kz)": Number(totals.spent.toFixed(2)),
      "Saldo (Kz)": Number(totals.balance.toFixed(2)),
    });
    const ws = XLSX.utils.json_to_sheet(data);
    ws["!cols"] = [{ wch: 5 }, { wch: 38 }, { wch: 18 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Saldos por ECA");
    XLSX.writeFile(wb, `saldos_por_eca_${provinceName.replace(/\s+/g, "_").toLowerCase()}.xlsx`);
  };

  const sortHead = (key: SortKey, label: string, className = "text-right") => (
    <TableHead className={className} aria-sort={sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleSort(key)}>
        {label} <ArrowUpDown className="h-3 w-3" aria-hidden />
      </button>
    </TableHead>
  );

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <School className="h-4 w-4 text-primary" />
            Saldos por ECA
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Agricultores e saldos por escola de campo na província escolhida.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={provinceId} onValueChange={setSelected} disabled={provinces.length === 0}>
            <SelectTrigger className="h-9 w-[180px]" aria-label="Província">
              <SelectValue placeholder="Província" />
            </SelectTrigger>
            <SelectContent className="max-h-[300px]">
              {provinces.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Pesquisar ECA…"
            aria-label="Pesquisar ECA"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-[200px]"
          />
          <Button size="sm" variant="outline" onClick={exportXlsx} disabled={isLoading || filteredSorted.length === 0}>
            <Download className="h-4 w-4" />
            XLSX
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {provinces.length === 0 ? (
          <EmptyState icon={School} title="Sem agricultores" description="Não há agricultores nas províncias a que tem acesso." />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
          </div>
        ) : filteredSorted.length === 0 ? (
          <EmptyState icon={School} title="Sem ECAs" description="Nenhum resultado para os filtros aplicados." />
        ) : (
          <div className="max-h-[480px] overflow-auto rounded-md border">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  {sortHead("eca", "ECA", "")}
                  <TableHead className="hidden md:table-cell">Município</TableHead>
                  {sortHead("farmers", "Nº")}
                  {sortHead("received", "Recebido (Kz)")}
                  {sortHead("spent", "Gasto (Kz)")}
                  {sortHead("balance", "Saldo (Kz)")}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSorted.map((r) => (
                  <TableRow key={r.eca_id ?? "none"}>
                    <TableCell className={r.eca ? "font-medium" : "italic text-muted-foreground"}>{r.eca ?? NO_ECA}</TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">{r.municipality ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.farmers.toLocaleString("pt-AO")}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(r.received)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt(r.spent)}</TableCell>
                    <TableCell className={`text-right tabular-nums font-medium ${r.balance < 0 ? "text-destructive" : ""}`}>{fmt(r.balance)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="sticky bottom-0 bg-muted font-semibold">
                  <TableCell>TOTAL</TableCell>
                  <TableCell className="hidden md:table-cell" />
                  <TableCell className="text-right tabular-nums">{totals.farmers.toLocaleString("pt-AO")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt(totals.received)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt(totals.spent)}</TableCell>
                  <TableCell className={`text-right tabular-nums ${totals.balance < 0 ? "text-destructive" : ""}`}>{fmt(totals.balance)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
        {provinces.length > 0 && (
          <p className="mt-3 text-[11px] text-muted-foreground">
            A mostrar {filteredSorted.length} linha{filteredSorted.length === 1 ? "" : "s"} • Província: {provinceName}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default EcaBalanceTable;
