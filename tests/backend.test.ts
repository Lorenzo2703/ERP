import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("mantiene SQLite come default locale", async () => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("ERP_BACKEND", undefined);
  expect((await import("../src/lib/backend")).useSupabase).toBe(false);
});

it("rifiuta SQLite su Vercel e accetta solo il backend Supabase esplicito", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("ERP_BACKEND", undefined);
  await expect(import("../src/lib/backend")).rejects.toThrow("SQLite locale non è persistente");
  vi.resetModules();
  vi.stubEnv("ERP_BACKEND", "supabase");
  expect((await import("../src/lib/backend")).useSupabase).toBe(true);
});
