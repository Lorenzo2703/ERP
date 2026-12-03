import { describe, expect, it } from "vitest";
import { buildStatistics } from "../src/lib/statistics";

describe("statistiche magazzino", () => {
  it("riempie 90 giorni civili italiani con zeri anche attraverso il cambio di ora", () => {
    const now = new Date("2026-03-30T12:00:00Z");
    const data = buildStatistics([], [
      { tipo: "CARICO", createdAt: new Date("2026-03-28T23:30:00Z") },
      { tipo: "SCARICO", createdAt: new Date("2026-03-29T22:30:00Z") },
      { tipo: "CARICO", createdAt: new Date("2026-03-30T13:00:00Z") },
      { tipo: "CARICO", createdAt: new Date("2025-12-30T12:00:00Z") },
    ], now);
    expect(data.daily).toHaveLength(90);
    expect(data.daily[0]).toEqual({ giorno: "2025-12-31", carichi: 0, scarichi: 0 });
    expect(data.daily.at(-2)).toEqual({ giorno: "2026-03-29", carichi: 1, scarichi: 0 });
    expect(data.daily.at(-1)).toEqual({ giorno: "2026-03-30", carichi: 0, scarichi: 1 });
    expect(data.daily.reduce((sum, day) => sum + day.carichi + day.scarichi, 0)).toBe(2);
  });
  it("il periodo include oggi in Italia anche prima della mezzanotte UTC", () => {
    const data = buildStatistics([], [
      { tipo: "CARICO", createdAt: new Date("2026-12-02T23:15:00Z") },
    ], new Date("2026-12-02T23:30:00Z"));
    expect(data.daily.at(-1)).toEqual({ giorno: "2026-12-03", carichi: 1, scarichi: 0 });
  });
  it("calcola valori per categoria con precisione esatta e stati senza sovrapposizioni", () => {
    const result = buildStatistics([
      { categoria: "Casa", quantitaMilli: 1250, prezzoUnitarioCentesimi: 199, scortaMinimaMilli: 1000 },
      { categoria: "Casa", quantitaMilli: 1, prezzoUnitarioCentesimi: 199, scortaMinimaMilli: 1 },
      { categoria: "Alimentari", quantitaMilli: 0, prezzoUnitarioCentesimi: 500, scortaMinimaMilli: 0 },
    ], []);
    expect(result.totalValue).toBe(2.49);
    expect(result.categories).toEqual([{ categoria: "Casa", valore: 2.49 }, { categoria: "Alimentari", valore: 0 }]);
    expect(result.stock.map((row) => row.articoli)).toEqual([1, 1, 1]);
    expect(result.totalArticles).toBe(3);
    expect(result.categoryCounts).toEqual([
      { categoria: "Casa", articoli: 2, critici: 1 },
      { categoria: "Alimentari", articoli: 1, critici: 1 },
    ]);
  });
  it("stima i riordini necessari per raggiungere la scorta minima", () => {
    const result = buildStatistics([
      { id: "empty", codice: "A-1", nome: "Esaurito", categoria: "Casa", unitaMisura: "kg", quantitaMilli: 0, prezzoUnitarioCentesimi: 199, scortaMinimaMilli: 3000 },
      { id: "at-minimum", codice: "A-2", nome: "Al minimo", categoria: "Casa", unitaMisura: "pz", quantitaMilli: 3000, prezzoUnitarioCentesimi: 500, scortaMinimaMilli: 3000 },
      { id: "healthy", codice: "A-3", nome: "Disponibile", categoria: "Casa", unitaMisura: "pz", quantitaMilli: 5000, prezzoUnitarioCentesimi: 500, scortaMinimaMilli: 1000 },
    ], []);

    expect(result.reorderArticles.map(({ id, daOrdinareMilli }) => ({ id, daOrdinareMilli }))).toEqual([
      { id: "empty", daOrdinareMilli: 3000 },
      { id: "at-minimum", daOrdinareMilli: 0 },
    ]);
    expect(result.reorderValue).toBe(5.97);
  });
  it("riepiloga gli scarichi per prodotto e conserva categoria e prezzo anche per articoli archiviati", () => {
    const now = new Date("2026-03-30T12:00:00Z");
    const result = buildStatistics([
      { id: "active", codice: "A-1", nome: "Prodotto attivo", categoria: "Casa", unitaMisura: "pz", quantitaMilli: 1_000, prezzoUnitarioCentesimi: 250, scortaMinimaMilli: 0 },
      { id: "never-sold", codice: "A-2", nome: "Mai scaricato", categoria: "Casa", unitaMisura: "pz", quantitaMilli: 1_000, prezzoUnitarioCentesimi: 100, scortaMinimaMilli: 0 },
    ], [
      {
        tipo: "SCARICO", createdAt: new Date("2026-03-30T10:00:00Z"), articoloId: "active",
        codice: "A-1", nome: "Prodotto attivo", unitaMisura: "pz", quantitaMilli: 1_500,
        articolo: { archivedAt: null, categoria: "Casa", prezzoUnitarioCentesimi: 250 },
      },
      {
        tipo: "SCARICO", createdAt: new Date("2026-03-29T10:00:00Z"), articoloId: "archived",
        codice: "A-3", nome: "Prodotto archiviato", unitaMisura: "kg", quantitaMilli: 2_000,
        articolo: { archivedAt: new Date("2026-03-29T12:00:00Z"), categoria: "Giardino", prezzoUnitarioCentesimi: 300 },
      },
      {
        tipo: "CARICO", createdAt: new Date("2026-03-30T11:00:00Z"), articoloId: "active",
        codice: "A-1", nome: "Prodotto attivo", unitaMisura: "pz", quantitaMilli: 9_000,
        articolo: { archivedAt: null, categoria: "Casa", prezzoUnitarioCentesimi: 250 },
      },
    ], now);

    expect(result.products).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "active", scarichiMilli: expect.arrayContaining([1_500]) }),
      expect.objectContaining({ id: "archived", categoria: "Giardino", prezzoUnitarioCentesimi: 300 }),
      expect.objectContaining({ id: "never-sold", nome: "Mai scaricato" }),
    ]));
    const active = result.products.find((product) => product.id === "active")!;
    const archived = result.products.find((product) => product.id === "archived")!;
    const untouched = result.products.find((product) => product.id === "never-sold")!;
    expect(active.scarichiMilli.at(-1)).toBe(1_500);
    expect(archived.scarichiMilli.at(-2)).toBe(2_000);
    expect(untouched.scarichiMilli.every((quantity) => quantity === 0)).toBe(true);
  });
  it("restituisce stati vuoti senza percentuali o valori non numerici", () => {
    const result = buildStatistics([], []);
    expect(result.totalArticles).toBe(0);
    expect(result.totalValue).toBe(0);
    expect(result.categories).toEqual([]);
    expect(result.categoryCounts).toEqual([]);
    expect(result.reorderArticles).toEqual([]);
    expect(result.reorderValue).toBe(0);
    expect(result.stock.every((row) => row.articoli === 0)).toBe(true);
    expect(result.daily.every((day) => day.carichi === 0 && day.scarichi === 0)).toBe(true);
  });
});
