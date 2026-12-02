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
  });
  it("restituisce stati vuoti senza percentuali o valori non numerici", () => {
    const result = buildStatistics([], []);
    expect(result.totalArticles).toBe(0);
    expect(result.totalValue).toBe(0);
    expect(result.categories).toEqual([]);
    expect(result.stock.every((row) => row.articoli === 0)).toBe(true);
    expect(result.daily.every((day) => day.carichi === 0 && day.scarichi === 0)).toBe(true);
  });
});
