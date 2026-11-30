import { describe, it, expect, vi, afterEach } from "vitest";

async function importClientWithoutEnv() {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
  return import("@/integrations/supabase/client");
}

describe("Supabase opcional", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("importa sem as variáveis do Supabase", async () => {
    const mod = await importClientWithoutEnv();

    expect(mod.isSupabaseConfigured).toBe(false);
    expect(mod.supabase).toBeDefined();
  });

  it("consultas resolvem com erro em vez de lançar", async () => {
    const { supabase } = await importClientWithoutEnv();

    const res = await supabase.from("farmers").select("id").eq("province", "Benguela").limit(5);

    expect(res.data).toBeNull();
    expect(res.error?.code).toBe("SUPABASE_NOT_CONFIGURED");
  });

  it("auth e realtime não lançam", async () => {
    const { supabase } = await importClientWithoutEnv();

    const session = await supabase.auth.getSession();
    expect(session.error).toBeTruthy();

    const { data } = supabase.auth.onAuthStateChange(() => {});
    expect(() => data.subscription.unsubscribe()).not.toThrow();

    const channel = supabase.channel("x").on("postgres_changes" as never, {} as never, () => {}).subscribe();
    expect(() => supabase.removeChannel(channel)).not.toThrow();
  });
});
