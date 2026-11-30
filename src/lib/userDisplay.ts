import type { ApiRole } from "@/integrations/api/auth";

/** Nomes dos perfis de sistema, para quando o perfil não tem descrição. */
const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  gestor_incentivos: "Gestor de Incentivos",
  senior_agricultura: "Sénior Agricultura",
  senior_monitoria: "Sénior Monitoria",
  junior_monitoria: "Júnior Monitoria",
  junior_agricultura: "Júnior Agricultura",
  senior_agronegocio: "Sénior Agronegócio",
  junior_agronegocio: "Júnior Agronegócio",
  tecnico_extensionista: "Técnico Extensionista",
};

/** Nome do perfil a mostrar: a descrição da API, o nome conhecido ou o código. */
export const roleLabel = (role?: Pick<ApiRole, "name" | "description"> | null): string => {
  if (!role) return "Sem perfil";
  return role.description || ROLE_LABELS[role.name] || role.name;
};

/** Iniciais para o avatar ("João da Silva" → "JS"). */
export const initialsOf = (name: string): string => {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "U";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
};
