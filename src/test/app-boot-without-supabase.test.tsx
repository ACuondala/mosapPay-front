import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

describe("Arranque da app", () => {
  it("arranca sem as variáveis do Supabase e mostra o login", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("VITE_SUPABASE_PROJECT_ID", "");
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    window.history.pushState({}, "", "/auth");

    const { default: App } = await import("@/App");
    render(<App />);

    expect(await screen.findByText("Bem-vindo de volta", {}, { timeout: 15_000 })).toBeInTheDocument();
    // Importar a app inteira é lento quando corre em paralelo com a suite.
  }, 30_000);
});
