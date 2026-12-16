import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Search, Store } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { suppliersApi, STATUS_LABELS } from "@/integrations/api/suppliers";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  ativo: "border-success/30 bg-success/10 text-success",
  disponivel: "border-success/30 bg-success/10 text-success",
  pendente: "border-warning/30 bg-warning/10 text-warning",
  reservado: "border-warning/30 bg-warning/10 text-warning",
  bloqueado: "border-destructive/30 bg-destructive/10 text-destructive",
  inativo: "border-border bg-muted text-muted-foreground",
  indisponivel: "border-border bg-muted text-muted-foreground",
  descontinuado: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-normal", STATUS_STYLES[status], className)}>
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

/** Logótipo (lido com o token) ou o ícone de loja. */
export function SupplierLogo({ url, version, className }: { url: string | null; version?: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    setSrc(null);
    if (!url) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    suppliersApi.fetchLogo(url).then((blob) => {
      if (cancelled || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, version]);

  return (
    <div className={cn("flex flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10", className ?? "h-11 w-11")}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Store className="h-1/2 w-1/2 text-primary" />}
    </div>
  );
}

/** Campo de formulário com etiqueta e o erro devolvido pela API. */
export function Field({ label, error, hint, required, children, className, htmlFor }: {
  label: string;
  /** id do campo, para a etiqueta o identificar (leitores de ecrã, clique). */
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-sm" htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Confirmação de uma ação destrutiva; fica aberta enquanto a ação corre. */
export function ConfirmDialog({ open, title, description, confirmLabel = "Eliminar", pending, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && !pending && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={pending}
            onClick={(e) => { e.preventDefault(); onConfirm(); }}
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Pesquisa das listas paginadas (a API filtra). */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className="relative sm:w-72">
      <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8" aria-label={placeholder} />
    </div>
  );
}
