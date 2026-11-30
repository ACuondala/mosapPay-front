import { z } from "zod";

/** Idade mínima do agricultor (igual à da API). */
export const FARMER_MIN_AGE = 15;

/** Data de nascimento mais recente aceite (AAAA-MM-DD): hoje há FARMER_MIN_AGE anos. */
export const farmerMaxBirthDate = (today = new Date()) => {
  const d = new Date(today.getFullYear() - FARMER_MIN_AGE, today.getMonth(), today.getDate());
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Código do agricultor: AGR-<telefone>, sem o indicativo 244. Sem telefone, null. */
export const farmerCodeFromPhone = (phone?: string | null) => {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("244")) digits = digits.slice(3);
  return digits ? `AGR-${digits}` : null;
};

/**
 * Registo de agricultor. Segue as regras da API (/farmers), que valida de novo:
 * o formulário só evita idas ao servidor com erros óbvios.
 */
export const farmerSchema = z.object({
  nome: z.string().trim()
    .min(3, "Nome deve ter pelo menos 3 caracteres")
    .max(255, "Nome muito longo")
    .regex(/^[\p{L}\s'.-]+$/u, "O nome só pode conter letras, espaços, apóstrofos, pontos e hífens"),
  bi: z.string().trim().regex(/^$|^\d{9}[A-Za-z]{2}\d{3}$/, "BI inválido (9 dígitos, 2 letras e 3 dígitos, ex.: 000000000LA000)").optional().or(z.literal("")),
  dataNascimento: z.string()
    .refine((v) => !v || v <= farmerMaxBirthDate(), `O agricultor tem de ter pelo menos ${FARMER_MIN_AGE} anos`)
    .optional().or(z.literal("")),
  genero: z.enum(["M", "F"]).optional().or(z.literal("")),
  telefone: z.string()
    .refine((v) => !v.trim() || /^(\+?244)?9\d{8}$/.test(v.replace(/[\s\-()]/g, "")),
      "Telefone inválido: 9 dígitos a começar por 9 (ex.: 923456789) ou 244 seguido de 9 dígitos (ex.: 244923456789)")
    .refine((v) => !/^(\+?244)?(\d)\2{8}$/.test(v.replace(/[\s\-()]/g, "")), "Telefone inválido (todos os dígitos iguais)")
    .optional().or(z.literal("")),
  provincia: z.string().min(1, "Província é obrigatória"),
  municipio: z.string().min(1, "Município é obrigatório"),
  escolaCampo: z.string().optional().or(z.literal("")),
  patec: z.string().trim().min(1, "PATEC é obrigatório"),
});

export const dependentSchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter pelo menos 2 caracteres").max(100, "Nome muito longo"),
  relationship: z.string().min(1, "Parentesco é obrigatório"),
  gender: z.string().optional().or(z.literal("")),
  // Mesma regra da data de nascimento do produtor (idade mínima FARMER_MIN_AGE).
  birth_date: z.string()
    .refine((v) => !v || v <= farmerMaxBirthDate(), `O dependente tem de ter pelo menos ${FARMER_MIN_AGE} anos`)
    .optional().or(z.literal("")),
  education: z.string().optional().or(z.literal("")),
  occupation: z.string().trim().max(100, "Ocupação muito longa").optional().or(z.literal("")),
});

export const parcelSchema = z.object({
  culture: z.string().min(1, "Cultura é obrigatória"),
  area: z.string().regex(/^[0-9]+(\.[0-9]+)?$/, "Área deve ser um número válido"),
  lat: z.string().regex(/^$|^-?[0-9]+(\.[0-9]+)?$/, "Latitude inválida").optional().or(z.literal("")),
  lon: z.string().regex(/^$|^-?[0-9]+(\.[0-9]+)?$/, "Longitude inválida").optional().or(z.literal("")),
});

export const transactionSchema = z.object({
  product: z.string().trim().min(1, "Produto é obrigatório").max(200, "Produto muito longo"),
  empresa: z.string().trim().min(1, "Empresa é obrigatória").max(200, "Empresa muito longa"),
  valor: z.string().min(1, "Valor é obrigatório").regex(/^[0-9.,]+$/, "Valor deve ser numérico"),
  transaction_date: z.string().optional().or(z.literal("")),
});
