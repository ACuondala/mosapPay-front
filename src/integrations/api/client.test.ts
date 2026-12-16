import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_ERROR_MESSAGE, apiFetch, getErrorMessage, readableErrorMessage } from "./client";

describe("mensagens de erro da API", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("mantém as mensagens em português da API", () => {
    expect(readableErrorMessage(403, { message: "Não tem permissão para ver as escolas de campo." }))
      .toBe("Não tem permissão para ver as escolas de campo.");
  });

  it("troca as mensagens técnicas do Laravel e nunca mostra o texto de um 5xx", () => {
    expect(readableErrorMessage(401, { message: "Unauthenticated." })).toBe("A sua sessão terminou. Inicie sessão novamente.");
    expect(readableErrorMessage(404, { message: "The route api/v1/x could not be found." })).toBe("O registo ou a página pedida não existe.");
    expect(readableErrorMessage(429, { message: "Too Many Attempts." })).toMatch(/Aguarde um momento/);
    expect(readableErrorMessage(500, { message: "SQLSTATE[42S22]: Column not found" })).toMatch(/erro no servidor/);
  });

  it("dá a primeira mensagem de validação", () => {
    const err = new ApiError("Os dados enviados não são válidos.", 422, { errors: { status: ["O estado deve ser ativa ou inativa."] } });
    expect(getErrorMessage(err)).toBe("O estado deve ser ativa ou inativa.");
  });

  it("explica quando não há ligação ao servidor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiFetch("/ecas")).rejects.toMatchObject({ status: 0, message: NETWORK_ERROR_MESSAGE });
  });
});
