import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthSessionMissingError } from "@supabase/supabase-js";

const state = vi.hoisted(() => ({
  user: { id: "admin-id", email: "admin@example.invalid" } as { id: string; email: string } | null,
  admin: true,
  signInError: false,
  rpcError: null as { code: string } | null,
  auditError: null as { code: string } | null,
  authEvents: [] as string[],
  userError: null as Error | null,
  signOut: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/backend", () => ({ useSupabase: true }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user }, error: state.userError }),
      signInWithPassword: async () => ({ error: state.signInError ? new Error("invalid") : null }),
      signOut: state.signOut,
    },
    rpc: async (name: string, params?: { p_action: string }) => {
      if (name === "erp_log_auth") {
        state.authEvents.push(params!.p_action);
        return { data: null, error: state.auditError };
      }
      return { data: state.admin, error: state.rpcError };
    },
  }),
}));

import { currentUser, requireUser } from "../src/lib/auth";
import { login, logout } from "../src/app/actions/auth";

beforeEach(() => {
  state.user = { id: "admin-id", email: "admin@example.invalid" };
  state.admin = true;
  state.signInError = false;
  state.rpcError = null;
  state.auditError = null;
  state.authEvents = [];
  state.userError = null;
  state.signOut.mockReset();
  state.signOut.mockResolvedValue({ error: null });
});

describe("autorizzazione Supabase", () => {
  it("distingue gli errori del servizio da un amministratore non autorizzato", async () => {
    state.rpcError = { code: "PGRST002" };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await login({ username: "admin@example.invalid", password: "password" })).toEqual({
        ok: false,
        message: "Verifica accesso Supabase non disponibile (PGRST002). Controlla lo stato del progetto e la cache dello schema API.",
      });
      expect(state.signOut).toHaveBeenCalledOnce();
      await expect(currentUser()).rejects.toThrow("temporaneamente non disponibile");
      expect(log).toHaveBeenCalledWith("Verifica amministratore Supabase non disponibile:", "PGRST002");
    } finally {
      log.mockRestore();
    }
  });
  it("richiede l'utente verificato e il permesso amministratore", async () => {
    expect(await currentUser()).toEqual({ id: "admin-id", username: "admin@example.invalid" });
    state.admin = false;
    expect(await currentUser()).toBeNull();
    await expect(requireUser()).rejects.toThrow("REDIRECT:/accedi");
    state.user = null;
    state.admin = true;
    expect(await currentUser()).toBeNull();
  });
  it("revoca la sessione dopo un login non autorizzato", async () => {
    state.admin = false;
    expect(await login({ username: "other@example.invalid", password: "password" })).toMatchObject({ ok: false });
    expect(state.signOut).toHaveBeenCalledOnce();
    state.admin = true;
    expect(await login({ username: "admin@example.invalid", password: "password" })).toMatchObject({ ok: true });
  });
  it("registra accesso e richiesta di uscita prima di chiudere la sessione", async () => {
    expect(await login({ username: "admin@example.invalid", password: "password" })).toMatchObject({ ok: true });
    await expect(logout()).rejects.toThrow("REDIRECT:/accedi");
    expect(state.authEvents).toEqual(["ACCESSO", "USCITA"]);
    expect(state.signOut).toHaveBeenCalledOnce();
  });
  it("completa l'uscita senza falsi errori se la sessione è già assente", async () => {
    state.user = null;
    state.userError = new AuthSessionMissingError();
    await expect(logout()).rejects.toThrow("REDIRECT:/accedi");
    expect(state.authEvents).toEqual([]);
    expect(state.signOut).toHaveBeenCalledOnce();
  });
  it("non segnala accesso riuscito se non può registrarlo e non nasconde errori di logout", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      state.auditError = { code: "PGRST202" };
      expect(await login({ username: "admin@example.invalid", password: "password" })).toMatchObject({ ok: false });
      expect(state.signOut).toHaveBeenCalledOnce();
      state.auditError = null;
      state.signOut.mockResolvedValue({ error: new Error("offline") });
      await expect(logout()).rejects.toThrow("Uscita non riuscita.");
    } finally {
      log.mockRestore();
    }
  });
});
