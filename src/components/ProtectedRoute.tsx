import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";

const ProtectedRoute = () => {
  const { user, loading, authReady, hasRole } = useAuth();

  if (loading || !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  // Um vendedor nunca vê a plataforma de backoffice (admin) — se o browser
  // abrir aqui (ex.: token de sessão anterior persistido, kiosk a arrancar
  // sempre em "/"), manda logo para o kiosk de venda em vez de deixar
  // aparecer, ainda que por instantes, o ecrã de admin sem menu nenhum.
  if (hasRole("vendedor")) {
    return <Navigate to="/fornecedor/pos/venda" replace />;
  }

  // A conta do fornecedor também não usa o backoffice: tem o seu portal.
  if (hasRole("fornecedor")) {
    return <Navigate to="/fornecedor" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
