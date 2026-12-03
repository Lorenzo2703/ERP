import type { Articolo, Movimento } from "../generated/prisma/client";
import { inventoryValue } from "./numbers";

type StockRow = Pick<Articolo, "categoria" | "quantitaMilli" | "scortaMinimaMilli" | "prezzoUnitarioCentesimi">
  & Partial<Pick<Articolo, "id" | "codice" | "nome" | "unitaMisura">>;
type MovementRow = Pick<Movimento, "createdAt" | "tipo">
  & Partial<Pick<Movimento, "articoloId" | "codice" | "nome" | "quantitaMilli" | "unitaMisura">>
  & { articolo?: Pick<Articolo, "archivedAt" | "categoria" | "prezzoUnitarioCentesimi"> };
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
  const dayIndexes = new Map(daily.map((day, index) => [day.giorno, index]));
  const products = new Map<string, {
    id: string;
    codice: string;
    nome: string;
    categoria: string;
    attivo: boolean;
    unitaMisura: Articolo["unitaMisura"];
    prezzoUnitarioCentesimi: number;
    scarichiMilli: number[];
  }>();
  for (const article of articles) {
    if (!article.id || !article.codice || !article.nome || !article.unitaMisura) continue;
    products.set(article.id, {
      id: article.id,
      codice: article.codice,
      nome: article.nome,
      categoria: article.categoria,
      attivo: true,
      unitaMisura: article.unitaMisura,
      prezzoUnitarioCentesimi: article.prezzoUnitarioCentesimi,
      scarichiMilli: Array(90).fill(0),
    });
  }
  for (const movement of movements) {
    if (movement.createdAt > now) continue;
    const giorno = romeDate.format(movement.createdAt);
    const day = days.get(giorno);
    if (day) {
      if (movement.tipo === "CARICO") day.carichi++;
      else day.scarichi++;
      if (movement.tipo === "SCARICO" && movement.articoloId && movement.quantitaMilli !== undefined
        && movement.codice && movement.nome && movement.unitaMisura && movement.articolo) {
        let product = products.get(movement.articoloId);
        if (!product) {
          product = {
            id: movement.articoloId,
            codice: movement.codice,
            nome: movement.nome,
            categoria: movement.articolo.categoria,
            attivo: movement.articolo.archivedAt === null,
            unitaMisura: movement.unitaMisura,
            prezzoUnitarioCentesimi: movement.articolo.prezzoUnitarioCentesimi,
            scarichiMilli: Array(90).fill(0),
          };
          products.set(product.id, product);
        }
        const index = dayIndexes.get(giorno);
        if (index !== undefined) product.scarichiMilli[index] += movement.quantitaMilli;
      }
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
  const categoryCounts = [...categories].map(([categoria, rows]) => ({
    categoria,
    articoli: rows.length,
    critici: rows.filter((article) => article.quantitaMilli <= article.scortaMinimaMilli).length,
  })).sort((a, b) => b.articoli - a.articoli || a.categoria.localeCompare(b.categoria, "it"));
  const reorderArticles = articles.filter((article): article is StockRow & Pick<Articolo, "id" | "codice" | "nome" | "unitaMisura"> =>
    article.quantitaMilli <= article.scortaMinimaMilli
      && Boolean(article.id && article.codice && article.nome && article.unitaMisura))
    .map((article) => ({
      id: article.id,
      codice: article.codice,
      nome: article.nome,
      categoria: article.categoria,
      unitaMisura: article.unitaMisura,
      quantitaMilli: article.quantitaMilli,
      scortaMinimaMilli: article.scortaMinimaMilli,
      daOrdinareMilli: Math.max(0, article.scortaMinimaMilli - article.quantitaMilli),
      prezzoUnitarioCentesimi: article.prezzoUnitarioCentesimi,
    }))
    .sort((a, b) => {
      const coverageA = a.scortaMinimaMilli > 0 ? a.quantitaMilli / a.scortaMinimaMilli : Number.POSITIVE_INFINITY;
      const coverageB = b.scortaMinimaMilli > 0 ? b.quantitaMilli / b.scortaMinimaMilli : Number.POSITIVE_INFINITY;
      return coverageA - coverageB || a.nome.localeCompare(b.nome, "it");
    });

  return {
    daily,
    categories: values,
    categoryCounts,
    reorderArticles,
    reorderValue: inventoryValue(reorderArticles.map((article) => ({
      quantitaMilli: article.daOrdinareMilli,
      prezzoUnitarioCentesimi: article.prezzoUnitarioCentesimi,
    }))),
    products: [...products.values()].sort((a, b) => a.nome.localeCompare(b.nome, "it") || a.codice.localeCompare(b.codice, "it")),
    stock,
    totalArticles: articles.length,
    totalValue: inventoryValue(articles),
    updatedAt: now.toISOString(),
  };
}

export type Statistics = ReturnType<typeof buildStatistics>;
