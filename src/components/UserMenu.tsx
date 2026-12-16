import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Loader2, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { initialsOf, roleLabel } from "@/lib/userDisplay";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface UserMenuProps {
  /** Página de perfil no menu (no portal do fornecedor, o perfil da empresa). */
  profilePath?: string;
  profileLabel?: string;
  /** Para onde vai depois de terminar a sessão. */
  logoutRedirect?: string;
}

/**
 * Utilizador autenticado no header: avatar com iniciais, nome e perfil
 * (o texto esconde-se em ecrãs pequenos) e menu com o email e o logout.
 */
export default function UserMenu({ profilePath = "/perfil", profileLabel = "O meu perfil", logoutRedirect }: UserMenuProps = {}) {
  const { user, authUser, profile, clearSession } = useAuth();
  const [leaving, setLeaving] = useState(false);

  if (!user) return null;

  const displayName = profile?.full_name || user.email || "Utilizador";
  const role = roleLabel(authUser?.role);

  const logout = () => {
    setLeaving(true);
    clearSession(logoutRedirect);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="group flex items-center gap-2.5 rounded-full py-1 pl-1 pr-1 sm:pr-2.5 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/70"
        aria-label={`Conta de ${displayName}`}
      >
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-gold text-xs font-semibold text-secondary-foreground ring-2 ring-background shadow-sm">
          {initialsOf(displayName)}
        </span>
        <span className="hidden min-w-0 flex-col text-left leading-tight sm:flex">
          <span className="max-w-[160px] truncate text-sm font-medium text-foreground">{displayName}</span>
          <span className="max-w-[160px] truncate text-[11px] text-muted-foreground">{role}</span>
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180 sm:block" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center gap-3 py-1">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gradient-gold text-sm font-semibold text-secondary-foreground">
              {initialsOf(displayName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{displayName}</p>
              <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                <ShieldCheck className="h-3 w-3 flex-shrink-0" />
                {role}
              </p>
            </div>
          </div>
        </DropdownMenuLabel>
        {user.email && (
          <div className="flex items-center gap-2 px-2 pb-2 text-xs text-muted-foreground">
            <Mail className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{user.email}</span>
          </div>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link to={profilePath}><UserRound className="mr-2 h-4 w-4" /> {profileLabel}</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            logout();
          }}
          disabled={leaving}
          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
        >
          {leaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}
          {leaving ? "A terminar sessão…" : "Terminar sessão"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
