import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PaginatedResponse } from "@/integrations/api/client";

interface ListPagerProps {
  meta: PaginatedResponse<unknown>["meta"] | undefined;
  onPageChange: (page: number) => void;
  /** A carregar outra página (mostra o indicador sem esconder a lista). */
  loading?: boolean;
  className?: string;
}

/** Rodapé "1–10 de 42  ‹ 1 / 5 ›" para listas paginadas pela API. */
export default function ListPager({ meta, onPageChange, loading, className = "" }: ListPagerProps) {
  const page = meta?.current_page ?? 1;
  const last = meta?.last_page ?? 1;
  const total = meta?.total ?? 0;

  return (
    <div className={`px-4 md:px-6 py-3 border-t border-border flex items-center justify-between text-xs md:text-sm text-muted-foreground ${className}`}>
      <span className="inline-flex items-center gap-2">
        {total > 0 ? `${meta?.from ?? 0}–${meta?.to ?? 0} de ${total}` : "0 de 0"}
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => onPageChange(page - 1)} aria-label="Página anterior">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium">{page} / {last}</span>
        <Button variant="outline" size="sm" disabled={page >= last || loading} onClick={() => onPageChange(page + 1)} aria-label="Página seguinte">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
