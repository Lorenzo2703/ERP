import "server-only";
import { requireUser } from "./auth";
import type { Articolo, Movimento } from "../generated/prisma/client";
import { useSupabase } from "./backend";
import { createClient } from "./server";

export function articleDto(row: Articolo) {
  return {
    id: row.id, codice: row.codice, barcode: row.barcode, nome: row.nome, categoria: row.categoria,
    unitaMisura: row.unitaMisura, quantita: row.quantitaMilli / 1000,
    scortaMinima: row.scortaMinimaMilli / 1000,
    prezzoUnitario: row.prezzoUnitarioCentesimi / 100,
    updatedAt: row.updatedAt.toISOString(), versione: row.versione,
  };
}

export function movementDto(row: Movimento & { articolo: { archivedAt: Date | null } }) {
  return {
    id: row.id, codice: row.codice, nome: row.nome, unitaMisura: row.unitaMisura,
    tipo: row.tipo, quantita: row.quantitaMilli / 1000,
    giacenzaRisultante: row.giacenzaRisultanteMilli / 1000,
    nota: row.nota, createdAt: row.createdAt.toISOString(),
    archiviato: row.articolo.archivedAt !== null,
  };
}

export type Article = ReturnType<typeof articleDto>;
export type Movement = ReturnType<typeof movementDto>;

export async function getArticles() {
  await requireUser();
  if (useSupabase) {
    const client = await createClient();
    const rows: Articolo[] = [];
    for (;;) {
      const { data, error } = await client.from("Articolo").select("*").is("archivedAt", null)
        .order("nome").order("id").range(rows.length, rows.length + 999);
      if (error) throw new Error("Lettura articoli non disponibile.");
      const batch = data as unknown as (Omit<Articolo, "updatedAt" | "archivedAt"> & { updatedAt: string; archivedAt: string | null })[];
      rows.push(...batch.map((row) => ({ ...row, updatedAt: new Date(row.updatedAt), archivedAt: row.archivedAt ? new Date(row.archivedAt) : null })));
      if (batch.length === 0) return rows;
    }
  }
  return (await import("./prisma")).prisma.articolo.findMany({ where: { archivedAt: null }, orderBy: { nome: "asc" } });
}

export async function getMovements(take?: number) {
  await requireUser();
  if (useSupabase) {
    const client = await createClient();
    type CloudRow = Omit<Movimento, "createdAt"> & {
      createdAt: string;
      articolo: { archivedAt: string | null; categoria: string; prezzoUnitarioCentesimi: number };
    };
    const rows: (Movimento & {
      articolo: { archivedAt: Date | null; categoria: string; prezzoUnitarioCentesimi: number };
    })[] = [];
    while (take === undefined || rows.length < take) {
      const size = Math.min(1000, take === undefined ? 1000 : take - rows.length);
      const { data, error } = await client.from("Movimento").select("*, articolo:Articolo!inner(archivedAt,categoria,prezzoUnitarioCentesimi)")
        .order("createdAt", { ascending: false }).order("id", { ascending: false })
        .range(rows.length, rows.length + size - 1);
      if (error) throw new Error("Lettura movimenti non disponibile.");
      const batch = data as unknown as CloudRow[];
      rows.push(...batch.map((row) => ({ ...row, createdAt: new Date(row.createdAt),
        articolo: {
          archivedAt: row.articolo.archivedAt ? new Date(row.articolo.archivedAt) : null,
          categoria: row.articolo.categoria,
          prezzoUnitarioCentesimi: row.articolo.prezzoUnitarioCentesimi,
        } })));
      if (batch.length === 0) break;
    }
    return rows;
  }
  return (await import("./prisma")).prisma.movimento.findMany({
    take, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { articolo: { select: { archivedAt: true, categoria: true, prezzoUnitarioCentesimi: true } } },
  });
}
