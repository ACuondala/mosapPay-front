import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ApiError, getErrorMessage } from "@/integrations/api/client";
import { authApi, type ApiUser } from "@/integrations/api/auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  Loader2, Mail, Lock, Shield, WifiOff, Wifi, Store, Fingerprint, Package, ShoppingCart,
  ArrowRight, CheckCircle2, KeyRound,
} from "lucide-react";
import { mosapLogo, LOGO_SIZES } from "@/config/brand";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { LoginButton } from "@/components/LoginButton";

type Profile = "backoffice" | "fornecedor";

const HIGHLIGHTS = [
  { icon: Fingerprint, title: "Cadastro Biométrico", desc: "Identificação segura por impressão digital." },
  { icon: Package, title: "Pacotes Tecnológicos", desc: "PATEC adaptado a cada agricultor." },
  { icon: ShoppingCart, title: "POS Comercial Integrado", desc: "Vendas e incentivos em tempo real." },
];

/** Página inicial de cada perfil, a partir do perfil devolvido pela API. */
function homePathFor(user: ApiUser): string {
  switch (user.role?.name) {
    case "fornecedor":
      return "/fornecedor";
    case "vendedor":
      return "/fornecedor/pos/venda";
    default:
      return "/";
  }
}

/** Mensagem da API (validação, credenciais, limite de tentativas) ou falha de rede. */
function loginErrorMessage(err: unknown): string {
  return err instanceof ApiError
    ? getErrorMessage(err)
    : "Não foi possível ligar ao servidor. Verifique a ligação e tente novamente.";
}

const Auth = () => {
  const [searchParams] = useSearchParams();
  const initialProfile: Profile = searchParams.get("profile") === "fornecedor" ? "fornecedor" : "backoffice";
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { setSession, authUser, authReady } = useAuth();

  useEffect(() => {
    if (authReady && authUser) {
      navigate(homePathFor(authUser), { replace: true });
    }
  }, [authReady, authUser, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = await authApi.login(email, password, profile);
      setSession(user);
      navigate(homePathFor(user), { replace: true });
    } catch (err) {
      toast({ title: "Não foi possível entrar", description: loginErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.1 } },
  };
  const itemVariants = {
    hidden: { opacity: 0, y: 16 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } },
  };

  const isSupplier = profile === "fornecedor";

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background">
      {/* Left Panel - Hero */}
      <motion.aside
        initial="hidden"
        animate="show"
        variants={containerVariants}
        className="relative lg:w-1/2 lg:min-h-screen flex flex-col justify-between p-8 lg:p-12 overflow-hidden"
        style={{ background: "var(--gradient-hero)" }}
      >
        {/* decorative blobs */}
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-primary-foreground/5 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-primary-foreground/5 blur-3xl pointer-events-none" />

        <motion.div variants={itemVariants} className="relative flex items-center gap-3">
          <div className="bg-card rounded-2xl p-2.5 shadow-lg">
            <img src={mosapLogo} alt="MOSAP3" className={LOGO_SIZES.auth} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-primary-foreground font-heading leading-tight">MOSAP3</h1>
            <p className="text-xs text-primary-foreground/70">Projecto Mosap3</p>
          </div>
        </motion.div>

        <div className="relative space-y-8 my-10 lg:my-0">
          <motion.div variants={itemVariants}>
            <h2 className="text-3xl lg:text-5xl font-bold text-primary-foreground font-heading leading-tight">
              Plataforma integrada para a <span className="text-warning">agricultura</span> angolana.
            </h2>
            <p className="mt-4 text-primary-foreground/80 text-base lg:text-lg max-w-md">
              Gestão de produtores, incentivos, pacotes tecnológicos e comércio — tudo num só lugar.
            </p>
          </motion.div>

          <motion.ul variants={containerVariants} className="space-y-4 max-w-md">
            {HIGHLIGHTS.map((h) => (
              <motion.li key={h.title} variants={itemVariants} className="flex items-start gap-4">
                <div className="flex-shrink-0 w-11 h-11 rounded-xl bg-primary-foreground/10 backdrop-blur-sm border border-primary-foreground/20 flex items-center justify-center">
                  <h.icon className="h-5 w-5 text-primary-foreground" />
                </div>
                <div>
                  <h3 className="text-primary-foreground font-semibold">{h.title}</h3>
                  <p className="text-primary-foreground/70 text-sm">{h.desc}</p>
                </div>
              </motion.li>
            ))}
          </motion.ul>
        </div>

        <motion.div variants={itemVariants} className="relative flex items-center justify-between text-xs text-primary-foreground/70">
          <span>© {new Date().getFullYear()} MOSAP3 · v1.0</span>
          <span className="hidden sm:inline">Apoio: suporte@mosap3.ao</span>
        </motion.div>
      </motion.aside>

      {/* Right Panel - Form */}
      <main className="lg:w-1/2 flex items-center justify-center p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="w-full max-w-md"
        >
          {/* Online status badge */}
          <div className="flex justify-end items-center mb-3">
            <div className={cn(
              "inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border",
              isOnline
                ? "bg-success/10 text-success border-success/20"
                : "bg-warning/10 text-warning border-warning/30"
            )}>
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? "Online" : "Offline"}
            </div>
          </div>

          <Card className="p-6 lg:p-8 shadow-xl border-border/60 backdrop-blur-sm">
            {/* Profile toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-lg mb-6">
              <button
                type="button"
                onClick={() => setProfile("backoffice")}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-medium transition-all",
                  !isSupplier
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Shield className="h-4 w-4" />
                Backoffice
              </button>
              <button
                type="button"
                onClick={() => setProfile("fornecedor")}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-medium transition-all",
                  isSupplier
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Store className="h-4 w-4" />
                Fornecedor
              </button>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={profile}
                initial={{ opacity: 0, x: isSupplier ? 10 : -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: isSupplier ? -10 : 10 }}
                transition={{ duration: 0.2 }}
              >
                {isSupplier ? (
                  <div className="mb-6 flex items-center gap-3">
                    <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 flex-shrink-0">
                      <Store className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold font-heading">Portal do Fornecedor</h2>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        Aceda à sua loja e terminal POS.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mb-6">
                    <h2 className="text-2xl font-bold font-heading">Bem-vindo de volta</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Aceda ao painel de gestão MOSAP3.
                    </p>
                  </div>
                )}

                {!isOnline && (
                  <div className="flex items-start gap-2 bg-warning/10 text-warning border border-warning/20 rounded-lg px-3 py-2 mb-4 text-xs">
                    <WifiOff className="h-4 w-4 flex-shrink-0 mt-0.5" />
                    <span>Sem ligação — o login requer internet.</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email *</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        placeholder={isSupplier ? "fornecedor@exemplo.ao" : "email@exemplo.ao"}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-10 h-11"
                        autoComplete="email"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password">{isSupplier ? "Password ou PIN *" : "Password *"}</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="password"
                        type="password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-10 h-11"
                        autoComplete="current-password"
                        required
                      />
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      {isSupplier ? (
                        <p className="text-xs text-muted-foreground">Vendedor: use o PIN do POS que a empresa lhe deu.</p>
                      ) : <span />}
                      <ForgotPasswordDialog />
                    </div>
                  </div>

                  <LoginButton
                    loading={loading}
                    disabled={!isOnline}
                    label={isSupplier ? "Entrar como Fornecedor" : "Entrar"}
                    icon={isSupplier ? Store : undefined}
                  />
                </form>

                <div className="mt-4 pt-4 border-t border-border text-center">
                  {isSupplier ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => navigate("/fornecedor/login")}
                      className="text-sm text-muted-foreground hover:text-foreground"
                    >
                      Registar nova empresa
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setProfile("fornecedor")}
                      className="text-sm text-muted-foreground hover:text-primary"
                    >
                      <Store className="h-3.5 w-3.5 mr-1.5" />
                      Voltar ao Portal do Fornecedor
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </Card>
        </motion.div>
      </main>
    </div>
  );
};

const ForgotPasswordDialog = () => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const reset = () => {
    setEmail("");
    setSubmitting(false);
    setSentMessage(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Este <form> vive dentro do DialogContent, que o Radix portaleia para
    // fora do <form> de login no DOM — mas o evento "submit" ainda propaga
    // pela árvore React (não pela árvore DOM), por isso sem stopPropagation()
    // o submit deste diálogo também disparava o handleSubmit do login.
    e.stopPropagation();
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(email);
      setSentMessage(res.message);
    } catch (err) {
      toast({ title: "Erro ao pedir recuperação", description: loginErrorMessage(err), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-primary hover:underline"
      >
        Esqueceu a password?
      </button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" />Recuperar Password</DialogTitle>
          <DialogDescription>
            {sentMessage
              ? "Verifique o seu email."
              : "Introduza o seu email — se existir uma conta, enviamos um link para definir uma nova password."}
          </DialogDescription>
        </DialogHeader>
        {sentMessage ? (
          <div className="flex items-start gap-2 bg-success/10 text-success border border-success/20 rounded-lg px-3 py-2 text-sm">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{sentMessage}</span>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3 pt-1">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="email"
                placeholder="email@exemplo.ao"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10"
                autoFocus
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Enviar link de recuperação
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default Auth;
