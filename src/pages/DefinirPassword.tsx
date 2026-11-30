import { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { getErrorMessage } from "@/integrations/api/client";
import { authApi } from "@/integrations/api/auth";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Loader2, Lock, CheckCircle2, XCircle, KeyRound } from "lucide-react";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";

const DefinirPassword = () => {
  const [searchParams] = useSearchParams();
  const { clearSession } = useAuth();
  const email = searchParams.get("email") || "";
  const token = searchParams.get("token") || "";
  const profile = searchParams.get("profile") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const linkInvalid = !email || !token;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      // Regras da password, confirmação e validade do link são verificadas pela API.
      await authApi.resetPassword({ email, token, password, password_confirmation: confirm });
      setDone(true);
      // Este ecrã não exige sessão (usa email+token), mas o browser pode ter
      // uma sessão antiga de outra pessoa guardada (ex.: um admin a testar o
      // link) — limpa-a antes de mandar para o login certo, senão a app
      // reencaminha logo para a conta antiga em vez de mostrar o formulário.
      const loginPath = profile === "fornecedor" ? "/auth?profile=fornecedor" : "/auth";
      setTimeout(() => clearSession(loginPath), 2500);
    } catch (err) {
      toast({ title: "Não foi possível definir a password", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-6">
          <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.auth} />
        </div>

        <Card className="p-6">
          {linkInvalid ? (
            <div className="text-center space-y-3">
              <XCircle className="h-10 w-10 text-destructive mx-auto" />
              <h1 className="text-lg font-bold font-heading">Link inválido</h1>
              <p className="text-sm text-muted-foreground">
                Este link está incompleto. Peça um novo através de "Esqueceu a password?" na página de login.
              </p>
              <Button asChild className="w-full mt-2">
                <Link to="/auth">Voltar ao login</Link>
              </Button>
            </div>
          ) : done ? (
            <div className="text-center space-y-3">
              <CheckCircle2 className="h-10 w-10 text-success mx-auto" />
              <h1 className="text-lg font-bold font-heading">Password definida!</h1>
              <p className="text-sm text-muted-foreground">A redireccionar para o login…</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-1">
                <KeyRound className="h-5 w-5 text-primary" />
                <h1 className="text-lg font-bold font-heading">Definir Password</h1>
              </div>
              <p className="text-sm text-muted-foreground mb-5">
                Conta: <strong>{email}</strong>
              </p>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">Nova Password *</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="new-password"
                      type="password"
                      placeholder="Maiúsculas, minúsculas, números e símbolos"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 h-11"
                      autoComplete="new-password"
                      autoFocus
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password">Confirmar Password *</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="confirm-password"
                      type="password"
                      placeholder="Repita a password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      className="pl-10 h-11"
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-11" disabled={submitting}>
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Guardar Password
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default DefinirPassword;
