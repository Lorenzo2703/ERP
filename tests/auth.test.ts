import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { testDatabase } from "./test-database";
import { hashPassword, tokenHash } from "../src/lib/credentials";

const state = vi.hoisted(() => ({ cookie: undefined as string | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => state.cookie ? { value: state.cookie } : undefined,
    set: (_: string, value: string) => { state.cookie = value; },
    delete: () => { state.cookie = undefined; },
  }),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const fixture = await testDatabase();
  return { prisma: fixture.db, fixture };
});

import { currentUser } from "../src/lib/auth";
import { login, logout } from "../src/app/actions/auth";
import { movementAction, saveArticleAction, archiveAction } from "../src/app/actions/inventory";
import { addUserAction } from "../src/app/actions/users";
import { createPairingAction, listScansAction, sendScanAction, removeScanAction, closePairingAction, importCatalogAction, lookupBarcodeAction } from "../src/app/actions/scanning";
import { prisma } from "../src/lib/prisma";

const password = randomBytes(20).toString("hex");
beforeAll(async () => {
  await prisma.amministratore.create({ data: { id: "admin", username: "test-admin", passwordHash: await hashPassword(password) } });
});
afterAll(async () => {
  const databaseModule = await import("@/lib/prisma") as typeof import("@/lib/prisma") & { fixture: Awaited<ReturnType<typeof testDatabase>> };
  await databaseModule.fixture.close();
});

describe("autenticazione locale", () => {
  it("rifiuta credenziali errate e limita i tentativi ripetuti", async () => {
    for (let index = 0; index < 5; index++) expect((await login({ username: "test-admin", password: "errata" })).ok).toBe(false);
    expect(await login({ username: "test-admin", password })).toMatchObject({ ok: false, message: "Troppi tentativi. Riprova tra 15 minuti." });
    await prisma.amministratore.update({ where: { id: "admin" }, data: { tentativi: 0, bloccatoFino: null } });
  });
  it("protegge anche le Server Actions chiamate senza sessione", async () => {
    state.cookie = undefined;
    for (const action of [
      () => movementAction({}), () => saveArticleAction({}), () => archiveAction({}),
      () => addUserAction({}),
      () => createPairingAction(), () => listScansAction({}),
      () => removeScanAction({}), () => closePairingAction({}), () => importCatalogAction([]), () => lookupBarcodeAction("123"),
    ]) {
      await expect(action()).rejects.toThrow("REDIRECT:/accedi");
    }
  });
  it("autorizza solo l'invio con QR valido senza richiedere un login sul telefono", async () => {
    await login({ username: "test-admin", password });
    const pairing = await createPairingAction();
    expect(pairing.ok).toBe(true);
    if (!pairing.ok) throw new Error(pairing.message);
    state.cookie = undefined;
    expect(await currentUser()).toBeNull();
    const request = { ...pairing.data, barcode: "0012345678905", requestId: randomUUID() };
    expect(await sendScanAction({})).toMatchObject({ ok: false });
    expect(await sendScanAction({ ...request, token: "b".repeat(64) })).toMatchObject({ ok: false });
    expect(await sendScanAction(request)).toMatchObject({ ok: true });
    expect(await sendScanAction(request)).toMatchObject({ ok: true });
    expect(await prisma.scansione.count({ where: { sessioneId: request.id } })).toBe(1);
    await expect(listScansAction(pairing.data)).rejects.toThrow("REDIRECT:/accedi");
    await expect(closePairingAction(pairing.data)).rejects.toThrow("REDIRECT:/accedi");
    expect(await prisma.articolo.count()).toBe(0);
    expect(await prisma.movimento.count()).toBe(0);
  });
  it("crea sessioni opache, controlla scadenza e revoca al logout", async () => {
    expect((await login({ username: "test-admin", password })).ok).toBe(true);
    expect(await currentUser()).toEqual({ id: "admin", username: "test-admin" });
    const token = state.cookie!;
    const session = await prisma.sessione.findUniqueOrThrow({ where: { tokenHash: tokenHash(token) } });
    expect(session.tokenHash).not.toBe(token);
    await prisma.sessione.update({ where: { tokenHash: session.tokenHash }, data: { scadeIl: new Date(0) } });
    expect(await currentUser()).toBeNull();
    await login({ username: "test-admin", password });
    const active = state.cookie!;
    await expect(logout()).rejects.toThrow("REDIRECT:/accedi");
    expect(state.cookie).toBeUndefined();
    expect(await prisma.sessione.findUnique({ where: { tokenHash: tokenHash(active) } })).toBeNull();
    expect(await prisma.registroAttivita.findFirst({ where: { azione: "USCITA", actorId: "admin" } })).toMatchObject({ username: "test-admin" });
  });
  it("aggiunge account indipendenti e attribuisce le operazioni alla sessione, non ai dati del modulo", async () => {
    await login({ username: "test-admin", password });
    const firstToken = state.cookie!;
    const secondPassword = randomBytes(20).toString("hex");
    expect(await addUserAction({ username: "second-admin", password: secondPassword })).toMatchObject({ ok: true });
    expect(await addUserAction({ username: "second-admin", password: secondPassword })).toMatchObject({ ok: false });
    const second = await prisma.amministratore.findUniqueOrThrow({ where: { username: "second-admin" } });
    expect(second.passwordHash).not.toBe(secondPassword);
    expect(await login({ username: "second-admin", password: secondPassword })).toMatchObject({ ok: true });
    expect(await currentUser()).toEqual({ id: second.id, username: "second-admin" });
    const data = { codice: "AUDIT-1", nome: "Tracciato", categoria: "Test", unitaMisura: "pz", quantita: "3", scortaMinima: "0", prezzoUnitario: "2", actorId: "admin" };
    expect(await saveArticleAction(data)).toMatchObject({ ok: true });
    const article = await prisma.articolo.findUniqueOrThrow({ where: { codice: "AUDIT-1" } });
    expect(await movementAction({ articoloId: article.id, tipo: "SCARICO", quantita: "1", nota: "Vendita" })).toMatchObject({ ok: true });
    expect(await saveArticleAction({ ...data, nome: "Aggiornato", quantita: "2" }, { id: article.id, versione: 1 })).toMatchObject({ ok: true });
    expect(await archiveAction({ id: article.id, versione: 2 })).toMatchObject({ ok: true });
    const logs = await prisma.registroAttivita.findMany({ where: { entitaId: article.id } });
    expect(logs.map((row) => row.azione).sort()).toEqual(["ARTICOLO_ARCHIVIATO", "ARTICOLO_CREATO", "ARTICOLO_MODIFICATO", "CARICO", "SCARICO"]);
    expect(logs.every((row) => row.actorId === second.id && row.username === "second-admin")).toBe(true);
    await expect(logout()).rejects.toThrow("REDIRECT:/accedi");
    expect(await prisma.registroAttivita.findFirst({ where: { actorId: second.id, azione: "USCITA" } })).not.toBeNull();
    expect(await prisma.sessione.findUnique({ where: { tokenHash: tokenHash(firstToken) } })).not.toBeNull();
    state.cookie = firstToken;
    expect(await currentUser()).toEqual({ id: "admin", username: "test-admin" });
  });
});
