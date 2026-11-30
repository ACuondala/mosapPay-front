import { describe, it, expect } from "vitest";
import { farmerSchema } from "@/lib/formValidation";

describe("Validação do Registo de Produtor", () => {
  const validFarmer = {
    nome: "João Manuel",
    bi: "123456789LA042",
    dataNascimento: "1965-03-15",
    genero: "M",
    telefone: "+244 923456789",
    provincia: "province-uuid",
    municipio: "municipality-uuid",
    escolaCampo: "eca-uuid",
    patec: "patec-uuid",
  };

  it("aceita dados válidos completos", () => {
    expect(farmerSchema.safeParse(validFarmer).success).toBe(true);
  });

  it("aceita os campos opcionais vazios", () => {
    const result = farmerSchema.safeParse({ ...validFarmer, bi: "", dataNascimento: "", genero: "", telefone: "", escolaCampo: "" });
    expect(result.success).toBe(true);
  });

  it("exige província, município e PATEC", () => {
    const result = farmerSchema.safeParse({ ...validFarmer, provincia: "", municipio: "", patec: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(["provincia", "municipio", "patec"]);
  });

  it("rejeita nome com menos de 3 caracteres", () => {
    const result = farmerSchema.safeParse({ ...validFarmer, nome: "Jo" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain("3 caracteres");
  });

  it("rejeita nome com números ou símbolos", () => {
    expect(farmerSchema.safeParse({ ...validFarmer, nome: "João 2" }).success).toBe(false);
  });

  it("aceita nomes com acentos, apóstrofos e hífens", () => {
    expect(farmerSchema.safeParse({ ...validFarmer, nome: "Ana-Maria D'Almeida Gonçalves" }).success).toBe(true);
  });

  it("rejeita BI fora do formato angolano", () => {
    const result = farmerSchema.safeParse({ ...validFarmer, bi: "ABC123" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain("BI inválido");
  });

  it("aceita BI em minúsculas (a API normaliza)", () => {
    expect(farmerSchema.safeParse({ ...validFarmer, bi: "005678901la042" }).success).toBe(true);
  });

  it("rejeita telefone com formato inválido", () => {
    const result = farmerSchema.safeParse({ ...validFarmer, telefone: "abc" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain("inválido");
  });

  it("só aceita os géneros M e F", () => {
    expect(farmerSchema.safeParse({ ...validFarmer, genero: "Masculino" }).success).toBe(false);
  });
});
