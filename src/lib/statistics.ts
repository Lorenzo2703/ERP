import type { Articolo, Movimento } from "../generated/prisma/client";
import { inventoryValue } from "./numbers";

type StockRow = Pick<Articolo, "categoria" | "quantitaMilli" | "scortaMinimaMilli" | "prezzoUnitarioCentesimi">;
type MovementRow = Pick<Movimento, "createdAt" | "tipo">;
const romeDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" });

export function buildStatistics(articles: StockRow[], movements: MovementRow[], now = new Date()) {
  const today = romeDate.format(now);
  const end = new Date(`${today}T12:00:00Z`);
  const daily = Array.from({ length: 90 }, (_, index) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() - (89 - index));
    return { giorno: date.toISOString().slice(0, 10), carichi: 0, scarichi: 0 };
  });
  const days = new Map(daily.map((day) => [day.giorno, day]));
  for (const movement of movements) {
    if (movement.createdAt > now) continue;
    const day = days.get(romeDate.format(movement.createdAt));
    if (day) {
      if (movement.tipo === "CARICO") day.carichi++;
      else day.scarichi++;
    }
  }

  const categories = new Map<string, StockRow[]>();
  const stock = [
    { stato: "disponibili" as const, nome: "Disponibile", articoli: 0, fill: "var(--color-disponibili)" },
    { stato: "bassi" as const, nome: "Scorta bassa", articoli: 0, fill: "var(--color-bassi)" },
    { stato: "esauriti" as const, nome: "Esaurito", articoli: 0, fill: "var(--color-esauriti)" },
  ];
  for (const article of articles) {
    const group = categories.get(article.categoria) ?? [];
    group.push(article);
    categories.set(article.categoria, group);
    const index = article.quantitaMilli === 0 ? 2 : article.quantitaMilli <= article.scortaMinimaMilli ? 1 : 0;
    stock[index].articoli++;
  }
  const values = [...categories].map(([categoria, rows]) => ({ categoria, valore: inventoryValue(rows) }))
    .sort((a, b) => b.valore - a.valore || a.categoria.localeCompare(b.categoria, "it"));

  return {
    daily,
    categories: values,
    stock,
    totalArticles: articles.length,
    totalValue: inventoryValue(articles),
    updatedAt: now.toISOString(),
  };
}

export type Statistics = ReturnType<typeof buildStatistics>;
