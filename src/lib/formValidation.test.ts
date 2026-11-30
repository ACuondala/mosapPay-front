import { describe, expect, it } from "vitest";
import { dependentSchema, farmerCodeFromPhone, farmerMaxBirthDate, farmerSchema } from "./formValidation";

const base = { nome: "Maria Domingos", provincia: "x", municipio: "y", patec: "z" };

describe("farmerSchema — telefone", () => {
  it.each(["9999999999", "999999999", "244999999999", "823456789", "92345678", "9234567890", "2449234567890", "24492345678", "+351923456789"])("rejeita %s", (telefone) => {
    expect(farmerSchema.safeParse({ ...base, telefone }).success).toBe(false);
  });

  it.each(["", "923 456 789", "+244 923-456-789", "244923456789"])("aceita %s", (telefone) => {
    expect(farmerSchema.safeParse({ ...base, telefone }).success).toBe(true);
  });
});

describe("farmerCodeFromPhone", () => {
  it("usa o telefone sem o indicativo 244", () => {
    expect(farmerCodeFromPhone("923 456 789")).toBe("AGR-923456789");
    expect(farmerCodeFromPhone("+244 923 456 789")).toBe("AGR-923456789");
    expect(farmerCodeFromPhone("")).toBeNull();
  });
});

describe("dependentSchema — data de nascimento", () => {
  const base = { name: "Ana Domingos", relationship: "Filho(a)" };
  const daysAfter = (iso: string, days: number) => {
    const d = new Date(`${iso}T12:00:00`);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  it("aceita quem tem pelo menos 15 anos ou sem data", () => {
    expect(dependentSchema.safeParse({ ...base, birth_date: farmerMaxBirthDate() }).success).toBe(true);
    expect(dependentSchema.safeParse({ ...base, birth_date: "" }).success).toBe(true);
  });

  it("recusa quem tem menos de 15 anos", () => {
    expect(dependentSchema.safeParse({ ...base, birth_date: daysAfter(farmerMaxBirthDate(), 1) }).success).toBe(false);
  });
});
