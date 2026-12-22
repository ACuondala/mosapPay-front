import { afterEach, describe, expect, it } from "vitest";
import { activeRealm, clearToken, getToken, pageRealms, realmForRole, setToken } from "@/integrations/api/client";

/** Backoffice, fornecedor e vendedor: uma sessão por área no mesmo browser. */
describe("sessões por área", () => {
  const go = (path: string) => window.history.pushState({}, "", path);

  afterEach(() => {
    go("/");
    for (const realm of ["backoffice", "fornecedor", "vendedor"] as const) clearToken(realm);
  });

  it("a área vem do perfil da conta", () => {
    expect(realmForRole("admin")).toBe("backoffice");
    expect(realmForRole("gestor_incentivos")).toBe("backoffice");
    expect(realmForRole("fornecedor")).toBe("fornecedor");
    expect(realmForRole("vendedor")).toBe("vendedor");
  });

  it("cada página usa a sessão da sua área", () => {
    expect(pageRealms("/agricultores", "")).toEqual(["backoffice"]);
    expect(pageRealms("/auth", "")).toEqual(["backoffice"]);
    expect(pageRealms("/auth", "?profile=fornecedor")).toEqual(["fornecedor", "vendedor"]);
    expect(pageRealms("/fornecedor/turnos", "")).toEqual(["fornecedor", "vendedor"]);
    expect(pageRealms("/fornecedor/pos/venda", "")).toEqual(["vendedor", "fornecedor"]);
  });

  it("as três sessões ficam abertas ao mesmo tempo e não se misturam", () => {
    setToken("tok-admin", "backoffice");
    setToken("tok-dono", "fornecedor");
    setToken("tok-vendedor", "vendedor");

    go("/agricultores");
    expect(getToken()).toBe("tok-admin");
    go("/fornecedor/turnos");
    expect(getToken()).toBe("tok-dono");
    go("/fornecedor/pos/venda");
    expect(getToken()).toBe("tok-vendedor");

    // Sair do POS não termina as outras sessões.
    clearToken();
    expect(getToken()).toBe("tok-dono"); // o fornecedor pode usar o POS
    go("/agricultores");
    expect(getToken()).toBe("tok-admin");
    go("/fornecedor");
    expect(activeRealm()).toBe("fornecedor");
  });

  it("o backoffice nunca usa a sessão do fornecedor ou do vendedor", () => {
    setToken("tok-dono", "fornecedor");
    setToken("tok-vendedor", "vendedor");
    go("/");
    expect(getToken()).toBeNull();
  });
});
