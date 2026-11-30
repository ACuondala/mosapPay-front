import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Navigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { canAccess } from "@/lib/navAccess";
import type { Database } from "@/integrations/supabase/types";
import AcessoNegado from "@/pages/AcessoNegado";

type AppRole = Database["public"]["Enums"]["app_role"];

interface RoleGuardProps {
  /** Usado só quando a rota não tem permissão RBAC definida. */
  allowedRoles: AppRole[];
  /** Permissão RBAC necessária (ex.: "users.view"); tem prioridade sobre allowedRoles. */
  permission?: string;
  children: React.ReactNode;
}

const RoleGuard = ({ allowedRoles, permission, children }: RoleGuardProps) => {
  const { roles, isAdmin, hasPermission, user, loading, authReady } = useAuth();
  const toastShown = useRef(false);

  // RBAC: as permissões vêm do perfil do utilizador (GET /auth/me).
  let hasAccess = true;
  if (user && !loading && authReady && !isAdmin && roles.length > 0) {
    hasAccess = canAccess({ permission, allowedRoles }, { isAdmin, roles, hasPermission });
  }

  useEffect(() => {
    if (!loading && user && roles.length > 0 && !isAdmin && !hasAccess && !toastShown.current) {
      toastShown.current = true;
      toast({
        title: "Acesso negado",
        description: "Não tem permissão para aceder a este módulo.",
        variant: "destructive",
      });
    }
  }, [loading, user, roles, isAdmin, hasAccess]);

  if (loading || !authReady) return null;
  if (!user) return <Navigate to="/auth" replace />;
  if (isAdmin) return <>{children}</>;
  if (roles.length === 0) return null;
  if (!hasAccess) return <AcessoNegado />;

  return <>{children}</>;
};

export default RoleGuard;
