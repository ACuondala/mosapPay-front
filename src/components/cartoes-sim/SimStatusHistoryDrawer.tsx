import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { getErrorMessage } from "@/integrations/api/client";
import { simCardsApi } from "@/integrations/api/simCards";
import { SimStatusBadge } from "./SimStatusBadge";
import { Loader2 } from "lucide-react";

const SOURCE_LABELS: Record<string, string> = { manual: "Edição manual" };

export function SimStatusHistoryDrawer({
  farmerId,
  farmerCode,
  farmerName,
  open,
  onOpenChange,
}: {
  farmerId: string | null;
  farmerCode?: string;
  farmerName?: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ["sim-status-history", farmerId],
    queryFn: () => simCardsApi.history(farmerId!),
    enabled: open && !!farmerId,
  });
  const rows = query.data ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Histórico do Estado SIM</SheetTitle>
          <SheetDescription>{farmerName} · {farmerCode}</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          {query.isLoading && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>}
          {query.error && <p className="text-sm text-destructive text-center py-6">{getErrorMessage(query.error)}</p>}
          {!query.isLoading && !query.error && rows.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">Sem alterações registadas.</p>
          )}
          {rows.map((r) => (
            <div key={r.id} className="border rounded-md p-3 space-y-1.5 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <SimStatusBadge status={r.old_status} />
                <span className="text-muted-foreground">→</span>
                <SimStatusBadge status={r.new_status} />
                <span className="ml-auto text-xs text-muted-foreground">
                  {new Date(r.created_at).toLocaleString("pt-AO")}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                Fonte: <span className="font-medium">{SOURCE_LABELS[r.source] ?? r.source}</span>
                {r.changed_by_name && <> · por {r.changed_by_name}</>}
              </div>
              {r.notes && <p className="text-xs italic">{r.notes}</p>}
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
