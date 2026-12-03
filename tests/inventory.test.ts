import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { testDatabase } from "./test-database";
import { createDatabase } from "../src/lib/database";
import { archiveArticle, recordMovement, saveArticle } from "../src/lib/inventory";
import { inputNumber, inventoryValue, parseScaled, stockStatus } from "../src/lib/numbers";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let serial = 0;
const product = (extra = {}) => ({
  codice: `TEST-${++serial}`, nome: "Prodotto prova", categoria: "Test", unitaMisura: "kg",
  quantita: "10", scortaMinima: "2", prezzoUnitario: "1,99", ...extra,
});
async function create(extra = {}) {
  const data = product(extra);
  await saveArticle(fixture.db, data);
  return fixture.db.articolo.findUniqueOrThrow({ where: { codice: data.codice } });
}
beforeAll(async () => { fixture = await testDatabase(); });
afterAll(async () => { await fixture?.close(); });

describe("precisione e alert", () => {
  it("gestisce virgola, millesimi e limiti senza arrotondamenti impliciti", () => {
    expect(parseScaled("12,345", 3)).toBe(12345);
    expect(parseScaled("0.001", 3)).toBe(1);
    for (const invalid of ["1,2345", "-1", "NaN", "", "1e3", "2.000,00", "2000000,001"]) expect(parseScaled(invalid, 3)).toBeNull();
    expect(parseScaled("1,234", 2)).toBeNull();
    expect(inputNumber(10000)).toBe("10");
    expect(inputNumber(0)).toBe("0");
  });
  it("include la soglia ed esaurito con soglia zero", () => {
    expect(stockStatus(0, 0)).toBe("Esaurito");
    expect(stockStatus(2, 2)).toBe("Scorta bassa");
    expect(stockStatus(2.001, 2)).toBe("Disponibile");
  });
  it("arrotonda ai centesimi solo dopo la somma dei valori", () => {
    expect(inventoryValue([
      { quantitaMilli: 1250, prezzoUnitarioCentesimi: 199 },
      { quantitaMilli: 1, prezzoUnitarioCentesimi: 199 },
    ])).toBe(2.49);
  });
});

describe("SQLite e movimenti", () => {
  it("crea il carico iniziale e rifiuta SKU duplicati", async () => {
    const article = await create();
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(1);
    await expect(saveArticle(fixture.db, product({ codice: article.codice.toLowerCase() }))).rejects.toMatchObject({ code: "P2002" });
  });
  it("non crea movimenti per una giacenza iniziale zero", async () => {
    const article = await create({ quantita: "0" });
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(0);
  });
  it("scarica esattamente fino alla soglia e restituisce l'avviso", async () => {
    const article = await create({ quantita: "2,001" });
    const result = await recordMovement(fixture.db, { articoloId: article.id, tipo: "SCARICO", quantita: "0,001", nota: "Vendita" });
    expect(result.warning).toContain("rimangono 2 kg");
    expect((await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } })).quantitaMilli).toBe(2000);
  });
  it("rifiuta scarichi insufficienti senza cambiare giacenza o storico", async () => {
    const article = await create({ quantita: "1" });
    await expect(recordMovement(fixture.db, { articoloId: article.id, tipo: "SCARICO", quantita: "1,001", nota: "" })).rejects.toThrow("Giacenza insufficiente");
    expect((await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } })).quantitaMilli).toBe(1000);
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(1);
  });
  it("esegue rollback della giacenza se la registrazione del movimento fallisce", async () => {
    const article = await create();
    await fixture.db.$executeRawUnsafe(`CREATE TRIGGER fail_movement BEFORE INSERT ON "Movimento" BEGIN SELECT RAISE(ABORT, 'test rollback'); END`);
    try {
      await expect(recordMovement(fixture.db, { articoloId: article.id, tipo: "CARICO", quantita: "1", nota: "" })).rejects.toThrow();
      expect((await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } })).quantitaMilli).toBe(10000);
    } finally {
      await fixture.db.$executeRawUnsafe("DROP TRIGGER fail_movement");
    }
  });
  it("annulla giacenza e movimento se non può salvare l'autore nel registro", async () => {
    const article = await create();
    const before = await fixture.db.registroAttivita.count({ where: { entitaId: article.id } });
    await fixture.db.$executeRawUnsafe(`CREATE TRIGGER fail_audit BEFORE INSERT ON "RegistroAttivita" BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`);
    try {
      await expect(recordMovement(fixture.db, { articoloId: article.id, tipo: "SCARICO", quantita: "1", nota: "" }, { id: "actor", username: "Operatore" })).rejects.toThrow();
      expect((await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } })).quantitaMilli).toBe(10000);
      expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(1);
      expect(await fixture.db.registroAttivita.count({ where: { entitaId: article.id } })).toBe(before);
    } finally {
      await fixture.db.$executeRawUnsafe("DROP TRIGGER fail_audit");
    }
  });
  it("impedisce che due scarichi concorrenti consumino la stessa disponibilita", async () => {
    const article = await create({ quantita: "1" });
    const secondConnection = createDatabase(fixture.url);
    let results: PromiseSettledResult<Awaited<ReturnType<typeof recordMovement>>>[];
    try {
      results = await Promise.allSettled([
        recordMovement(fixture.db, { articoloId: article.id, tipo: "SCARICO", quantita: "1", nota: "A" }),
        recordMovement(secondConnection, { articoloId: article.id, tipo: "SCARICO", quantita: "1", nota: "B" }),
      ]);
    } finally {
      await secondConnection.$disconnect();
    }
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } })).quantitaMilli).toBe(0);
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id, tipo: "SCARICO" } })).toBe(1);
  });
  it("traccia rettifiche e rifiuta form obsoleti, preservando gli snapshot", async () => {
    const article = await create();
    const data = product({ codice: article.codice, nome: "Nuovo nome", quantita: "2" });
    const result = await saveArticle(fixture.db, data, { id: article.id, versione: article.versione });
    expect(result.warning).toContain("Nuovo nome");
    const records = await fixture.db.movimento.findMany({ where: { articoloId: article.id } });
    expect(records.find((row) => row.nota === "Giacenza iniziale")?.nome).toBe("Prodotto prova");
    expect(records.find((row) => row.nota === "Rettifica inventario")).toMatchObject({ tipo: "SCARICO", quantitaMilli: 8000, giacenzaRisultanteMilli: 2000 });
    await expect(saveArticle(fixture.db, data, { id: article.id, versione: 0 })).rejects.toThrow("un'altra scheda");
    const updated = await fixture.db.articolo.findUniqueOrThrow({ where: { id: article.id } });
    await saveArticle(fixture.db, { ...data, categoria: "Altro" }, { id: article.id, versione: updated.versione });
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(2);
  });
  it("archivia senza eliminare lo storico e impedisce nuovi movimenti", async () => {
    const article = await create();
    await archiveArticle(fixture.db, article.id, article.versione);
    expect(await fixture.db.articolo.count({ where: { id: article.id, archivedAt: null } })).toBe(0);
    expect(await fixture.db.movimento.count({ where: { articoloId: article.id } })).toBe(1);
    await expect(recordMovement(fixture.db, { articoloId: article.id, tipo: "CARICO", quantita: "1", nota: "" })).rejects.toThrow("archiviato");
  });
  it("il seed e ripetibile e non sovrascrive giacenze esistenti", async () => {
    const runSeed = () => execFileSync(process.execPath, [join("node_modules", "tsx", "dist", "cli.mjs"), join("prisma", "seed.ts")], {
      env: { ...process.env, DATABASE_URL: fixture.url }, stdio: "pipe",
    });
    runSeed();
    const first = await fixture.db.articolo.findUniqueOrThrow({ where: { codice: "AL-001" } });
    await recordMovement(fixture.db, { articoloId: first.id, tipo: "SCARICO", quantita: "1", nota: "" });
    const count = await fixture.db.movimento.count();
    runSeed();
    expect(await fixture.db.movimento.count()).toBe(count);
    expect((await fixture.db.articolo.findUniqueOrThrow({ where: { codice: "AL-001" } })).quantitaMilli).toBe(first.quantitaMilli - 1000);
  });
});
