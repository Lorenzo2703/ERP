import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "./test-database";
import { createDatabase } from "../src/lib/database";
import { scanOperation, submitScan } from "../src/lib/scanning";
import { parseCatalogCsv } from "../src/lib/catalog-csv";
import { archiveArticle, saveArticle } from "../src/lib/inventory";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
const owner = "scanner-admin";
const hash = "a".repeat(64);
beforeAll(async () => { fixture = await testDatabase(); });
afterAll(async () => { await fixture?.close(); });

describe("scanner e riconoscimento prodotti", () => {
  it("valida CSV interi, conserva zeri iniziali e rifiuta duplicati e colonne scorrette", () => {
    const header = "barcode,nome,categoria,unitaMisura\n";
    expect(parseCatalogCsv(`${header}0012345678905,"Concime, orto",Fertilizzanti,kg`)[0]).toMatchObject({ barcode: "0012345678905", nome: "Concime, orto", unitaMisura: "kg" });
    for (const csv of [
      header, `${header}001,A,B,pz\n001,C,D,kg`, `${header}001,A,B,sacco`,
      `${header}001,A,,pz`, "codice,nome,categoria,unitaMisura\n001,A,B,pz",
      `${header}${Array.from({ length: 501 }, (_, i) => `${i},A,B,pz`).join("\n")}`,
    ]) expect(() => parseCatalogCsv(csv)).toThrow();
  });

  it("mantiene barcode univoci anche archiviati, preserva modifiche legacy e annulla carichi duplicati", async () => {
    const input = { codice: "BAR-1", barcode: "0012345678905", nome: "Concime prova", categoria: "Agricoltura", unitaMisura: "kg", quantita: "2", scortaMinima: "1", prezzoUnitario: "3" };
    await saveArticle(fixture.db, input);
    let article = await fixture.db.articolo.findUniqueOrThrow({ where: { codice: input.codice } });
    const legacy = { ...input, barcode: undefined };
    await saveArticle(fixture.db, { ...legacy, nome: "Nome aggiornato" }, { id: article.id, versione: article.versione });
    article = await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } });
    expect(article.barcode).toBe(input.barcode);
    await archiveArticle(fixture.db, article.id, article.versione);
    const movements = await fixture.db.movimento.count();
    await expect(saveArticle(fixture.db, { ...input, codice: "BAR-2" })).rejects.toMatchObject({ code: "P2002" });
    expect(await fixture.db.articolo.count({ where: { codice: "BAR-2" } })).toBe(0);
    expect(await fixture.db.movimento.count()).toBe(movements);
    await saveArticle(fixture.db, { ...input, codice: "BAR-3", barcode: "003" });
    const active = await fixture.db.articolo.findUniqueOrThrow({ where: { codice: "BAR-3" } });
    await expect(saveArticle(fixture.db, { ...input, codice: active.codice, quantita: "5" }, { id: active.id, versione: active.versione })).rejects.toMatchObject({ code: "P2002" });
    expect(await fixture.db.articolo.findUniqueOrThrow({ where: { id: active.id } })).toMatchObject({ barcode: "003", quantitaMilli: 2000, versione: 0 });
    expect(await fixture.db.movimento.count({ where: { articoloId: active.id } })).toBe(1);
  });

  it("associa proprietario e hash, deduplica ritentativi, revoca e non modifica il magazzino", async () => {
    const id = randomUUID();
    const request = randomUUID();
    const counts = [await fixture.db.articolo.count(), await fixture.db.movimento.count()];
    const operation = (type: "create" | "list" | "add" | "remove" | "close", code?: string) =>
      scanOperation(fixture.db, owner, type, id, hash, code, request);
    const before = Date.now();
    await operation("create");
    const expires = (await fixture.db.sessioneScansione.findUniqueOrThrow({ where: { id } })).scadeIl.getTime();
    expect(expires).toBeGreaterThanOrEqual(before + 30 * 60_000);
    expect(expires).toBeLessThanOrEqual(Date.now() + 30 * 60_000);
    expect((await fixture.db.sessioneScansione.findUniqueOrThrow({ where: { id } })).tokenHash).toBe(hash);
    await expect(scanOperation(fixture.db, "other", "list", id, hash)).rejects.toThrow("revocata");
    await expect(scanOperation(fixture.db, owner, "list", id, "b".repeat(64))).rejects.toThrow("revocata");
    await operation("add", "0012345678905");
    await operation("add", "0012345678905");
    expect(await operation("list")).toEqual([expect.objectContaining({ id: request, barcode: "0012345678905" })]);
    await expect(operation("add", "999")).rejects.toThrow("non coerente");
    expect([await fixture.db.articolo.count(), await fixture.db.movimento.count()]).toEqual(counts);
    await operation("remove");
    expect(await operation("list")).toEqual([]);
    await operation("close");
    await expect(operation("add", "123")).rejects.toThrow("revocata");
    expect(await fixture.db.scansione.count({ where: { sessioneId: id } })).toBe(0);
  });

  it("impone scadenza, 5 sessioni e 500 scansioni, consentendo ritentativi a coda piena", async () => {
    const ids = Array.from({ length: 6 }, () => randomUUID());
    for (const id of ids.slice(0, 5)) await scanOperation(fixture.db, owner, "create", id, hash);
    await expect(scanOperation(fixture.db, owner, "create", ids[5], hash)).rejects.toThrow("Troppe sessioni");
    const rows = Array.from({ length: 500 }, () => ({ sessioneId: ids[0], id: randomUUID(), barcode: "001" }));
    await fixture.db.scansione.createMany({ data: rows });
    await scanOperation(fixture.db, owner, "add", ids[0], hash, "001", rows[0].id);
    await expect(scanOperation(fixture.db, owner, "add", ids[0], hash, "002", randomUUID())).rejects.toThrow("Coda piena");
    await fixture.db.sessioneScansione.update({ where: { id: ids[0] }, data: { scadeIl: new Date(0) } });
    await expect(scanOperation(fixture.db, owner, "list", ids[0], hash)).rejects.toThrow("scaduta");
    await scanOperation(fixture.db, owner, "close", ids[0], hash);
    await scanOperation(fixture.db, owner, "create", ids[5], hash);
  });

  it("consente invii con il solo QR, rispettando token, proprietario, scadenza e limiti", async () => {
    const username = "public-scanner-admin";
    await fixture.db.amministratore.create({ data: { id: "admin", username, passwordHash: "unused-test-hash" } });
    const id = randomUUID();
    const requestId = randomUUID();
    await scanOperation(fixture.db, username, "create", id, hash);
    const counts = [await fixture.db.articolo.count(), await fixture.db.movimento.count()];
    const send = () => submitScan(fixture.db, id, hash, "0012345678905", requestId);
    await send();
    await send();
    expect(await fixture.db.scansione.count({ where: { sessioneId: id } })).toBe(1);
    await expect(submitScan(fixture.db, id, hash, "999", requestId)).rejects.toThrow("non coerente");
    await expect(submitScan(fixture.db, id, "b".repeat(64), "001", randomUUID())).rejects.toThrow("non valida");
    await expect(submitScan(fixture.db, randomUUID(), hash, "001", randomUUID())).rejects.toThrow("non valida");
    await fixture.db.scansione.createMany({ data: Array.from({ length: 499 }, () => ({ sessioneId: id, id: randomUUID(), barcode: "001" })) });
    await send();
    await expect(submitScan(fixture.db, id, hash, "001", randomUUID())).rejects.toThrow("Coda piena");
    await fixture.db.sessioneScansione.update({ where: { id }, data: { scadeIl: new Date(0) } });
    await expect(send()).rejects.toThrow("scaduta");
    await fixture.db.sessioneScansione.update({ where: { id }, data: { scadeIl: new Date(Date.now() + 60_000) } });
    await fixture.db.amministratore.update({ where: { id: "admin" }, data: { username: "changed-admin" } });
    await expect(send()).rejects.toThrow("non valida");
    await fixture.db.amministratore.update({ where: { id: "admin" }, data: { username } });
    await scanOperation(fixture.db, username, "close", id, hash);
    await expect(send()).rejects.toThrow("revocata");
    expect([await fixture.db.articolo.count(), await fixture.db.movimento.count()]).toEqual(counts);
  });

  it("esporta barcode e catalogo senza sessioni e mantiene compatibilità con backup precedenti", async () => {
    const directory = mkdtempSync(join(tmpdir(), "magazzino-export-test-"));
    try {
      await fixture.db.prodottoCatalogo.create({ data: { barcode: "0000123", nome: "Sementi esportate", categoria: "Agricoltura", unitaMisura: "conf" } });
      execFileSync(process.execPath, [resolve("scripts", "export-supabase.mjs"), fixture.url.slice(5)], { cwd: directory, stdio: "pipe" });
      let sql = readFileSync(join(directory, "supabase-import.sql"), "utf8");
      expect(sql).toContain('"barcode"');
      expect(sql).toContain("'0012345678905'");
      expect(sql).toContain('insert into public."ProdottoCatalogo"');
      expect(sql).toContain("'0000123'");
      expect(sql).not.toContain("tokenHash");
      expect(sql).not.toContain(hash);
      expect(sql).not.toContain("SessioneScansione");
      expect(() => execFileSync(process.execPath, [resolve("scripts", "export-supabase.mjs"), fixture.url.slice(5)], { cwd: directory, stdio: "pipe" })).toThrow();
      rmSync(join(directory, "supabase-import.sql"));
      const oldPath = join(directory, "old.db");
      const old = createDatabase(`file:${oldPath}`);
      try {
        const migration = readFileSync(join("prisma", "migrations", "20261202155708_init", "migration.sql"), "utf8");
        for (const statement of migration.split(";").filter((part) => part.trim())) await old.$executeRawUnsafe(statement);
      } finally { await old.$disconnect(); }
      execFileSync(process.execPath, [resolve("scripts", "export-supabase.mjs"), oldPath], { cwd: directory, stdio: "pipe" });
      sql = readFileSync(join(directory, "supabase-import.sql"), "utf8");
      expect(sql).not.toContain('"barcode"');
      expect(sql).not.toContain('"ProdottoCatalogo"');
    } finally { rmSync(directory, { recursive: true }); }
  });
});
