import { Prisma, type PrismaClient, type Articolo } from "../generated/prisma/client";
import { articoloSchema, movimentoSchema } from "./validation";
import { MAX_SCALED, parseScaled, inputNumber } from "./numbers";
import { writeAudit, type AuditActor } from "./audit";

export class InventoryError extends Error {}

function scaled(value: string, decimals: number) {
  const result = parseScaled(value, decimals);
  if (result === null) throw new InventoryError("Valore numerico non valido.");
  return result;
}

function snapshot(article: Articolo) {
  return {
    articoloId: article.id,
    codice: article.codice,
    nome: article.nome,
    unitaMisura: article.unitaMisura,
  };
}

function warning(article: Articolo) {
  return article.quantitaMilli <= article.scortaMinimaMilli
    ? `${article.nome}: rimangono ${inputNumber(article.quantitaMilli)} ${article.unitaMisura}. Scorta minima raggiunta.`
    : undefined;
}

export async function saveArticle(
  db: PrismaClient,
  raw: unknown,
  identity?: { id: string; versione: number },
  actor?: AuditActor,
) {
  const data = articoloSchema.parse(raw);
  const fields = {
    codice: data.codice,
    ...(data.barcode !== undefined ? { barcode: data.barcode || null } : {}),
    nome: data.nome,
    categoria: data.categoria,
    unitaMisura: data.unitaMisura,
    quantitaMilli: scaled(data.quantita, 3),
    scortaMinimaMilli: scaled(data.scortaMinima, 3),
    prezzoUnitarioCentesimi: scaled(data.prezzoUnitario, 2),
  };
  return db.$transaction(async (tx) => {
    if (!identity) {
      const article = await tx.articolo.create({ data: fields });
      await writeAudit(tx, actor, "ARTICOLO_CREATO", `${article.codice} · ${article.nome}`, article.id);
      if (article.quantitaMilli > 0) {
        await tx.movimento.create({ data: {
          ...snapshot(article), tipo: "CARICO", quantitaMilli: article.quantitaMilli,
          giacenzaRisultanteMilli: article.quantitaMilli, nota: "Giacenza iniziale",
        } });
        await writeAudit(tx, actor, "CARICO", `${article.codice} · ${inputNumber(article.quantitaMilli)} ${article.unitaMisura} · Giacenza iniziale`, article.id);
      }
      return { warning: undefined };
    }
    const previous = await tx.articolo.findFirst({
      where: { id: identity.id, archivedAt: null },
    });
    if (!previous) throw new InventoryError("Articolo non disponibile o archiviato.");
    if (previous.versione !== identity.versione) throw new InventoryError("Articolo aggiornato in un'altra scheda. Chiudi il modulo e ricarica i dati.");
    const delta = fields.quantitaMilli - previous.quantitaMilli;
    const updated = await tx.articolo.updateMany({
      where: { id: identity.id, versione: identity.versione, archivedAt: null },
      data: { ...fields, versione: { increment: 1 } },
    });
    if (updated.count !== 1) throw new InventoryError("Modifica concorrente: ricarica i dati e riprova.");
    const article = { ...previous, ...fields };
    await writeAudit(tx, actor, "ARTICOLO_MODIFICATO", `${article.codice} · ${article.nome}`, article.id);
    if (delta !== 0) {
      await tx.movimento.create({ data: {
        ...snapshot(article), tipo: delta > 0 ? "CARICO" : "SCARICO",
        quantitaMilli: Math.abs(delta), giacenzaRisultanteMilli: article.quantitaMilli,
        nota: "Rettifica inventario",
      } });
      await writeAudit(tx, actor, delta > 0 ? "CARICO" : "SCARICO", `${article.codice} · ${inputNumber(Math.abs(delta))} ${article.unitaMisura} · Rettifica inventario`, article.id);
    }
    return { warning: delta < 0 ? warning(article) : undefined };
  });
}

export async function recordMovement(db: PrismaClient, raw: unknown, actor?: AuditActor) {
  const data = movimentoSchema.parse(raw);
  const amount = scaled(data.quantita, 3);
  return db.$transaction(async (tx) => {
    const article = await tx.articolo.findFirst({
      where: { id: data.articoloId, archivedAt: null },
    });
    if (!article) throw new InventoryError("Articolo non disponibile o archiviato.");
    const updated = await tx.articolo.updateMany({
      where: {
        id: article.id,
        archivedAt: null,
        versione: article.versione,
        quantitaMilli: data.tipo === "SCARICO"
          ? { gte: amount }
          : { lte: MAX_SCALED - amount },
      },
      data: {
        quantitaMilli: { increment: data.tipo === "CARICO" ? amount : -amount },
        versione: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      if (data.tipo === "SCARICO" && article.quantitaMilli < amount) {
        throw new InventoryError(`Giacenza insufficiente: disponibili ${inputNumber(article.quantitaMilli)} ${article.unitaMisura}.`);
      }
      if (data.tipo === "CARICO" && article.quantitaMilli > MAX_SCALED - amount) {
        throw new InventoryError("Il carico supera la giacenza massima supportata.");
      }
      throw new InventoryError("Modifica concorrente: ricarica i dati e riprova.");
    }
    const remaining = article.quantitaMilli + (data.tipo === "CARICO" ? amount : -amount);
    await tx.movimento.create({ data: {
      ...snapshot(article), tipo: data.tipo, quantitaMilli: amount,
      giacenzaRisultanteMilli: remaining, nota: data.nota || null,
    } });
    await writeAudit(tx, actor, data.tipo, `${article.codice} · ${inputNumber(amount)} ${article.unitaMisura}${data.nota ? ` · ${data.nota}` : ""}`, article.id);
    return { warning: data.tipo === "SCARICO" ? warning({ ...article, quantitaMilli: remaining }) : undefined };
  });
}

export async function archiveArticle(db: PrismaClient, id: string, versione: number, actor?: AuditActor) {
  await db.$transaction(async (tx) => {
    const article = await tx.articolo.findUnique({ where: { id } });
    const result = await tx.articolo.updateMany({
      where: { id, versione, archivedAt: null },
      data: { archivedAt: new Date(), versione: { increment: 1 } },
    });
    if (result.count !== 1 || !article) throw new InventoryError("Articolo già archiviato o modificato. Ricarica i dati.");
    await writeAudit(tx, actor, "ARTICOLO_ARCHIVIATO", `${article.codice} · ${article.nome}`, id);
  });
}

export function databaseError(error: unknown): string | undefined {
  if (error instanceof InventoryError) return error.message;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Codice SKU o barcode già presente, anche tra gli articoli archiviati.";
    if (error.code === "P2034" || error.code === "P1008") return "Database occupato da un'altra operazione. Riprova.";
  }
  return undefined;
}
