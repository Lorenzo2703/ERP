import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { barcodeSchema } from "./validation";

export const pairingSchema = z.object({
  id: z.uuid(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const catalogProductSchema = z.object({
  barcode: barcodeSchema,
  nome: z.string().trim().min(1).max(120),
  categoria: z.string().trim().min(1).max(60),
  unitaMisura: z.enum(["pz", "kg", "lt", "conf"]),
});
export const catalogImportSchema = z.array(catalogProductSchema).min(1).max(500).refine(
  (rows) => new Set(rows.map((row) => row.barcode)).size === rows.length,
  "Il CSV contiene barcode duplicati.",
);
export const scanListSchema = z.array(z.object({
  id: z.uuid(), barcode: barcodeSchema, createdAt: z.string().datetime({ offset: true }),
}));
export type Pairing = z.infer<typeof pairingSchema>;
export type ScanItem = z.infer<typeof scanListSchema>[number];
export type CatalogProduct = z.infer<typeof catalogProductSchema>;
export type ScanOperation = "create" | "list" | "add" | "remove" | "close";

export class ScanningError extends Error {}

async function addScan(tx: Prisma.TransactionClient, id: string, barcode: unknown, requestId: unknown) {
  const parsedBarcode = barcodeSchema.parse(barcode);
  const parsedId = z.uuid().parse(requestId);
  const existing = await tx.scansione.findUnique({ where: { sessioneId_id: { sessioneId: id, id: parsedId } } });
  if (existing && existing.barcode !== parsedBarcode) throw new ScanningError("Richiesta di scansione non coerente.");
  if (!existing) {
    if (await tx.scansione.count({ where: { sessioneId: id } }) >= 500) throw new ScanningError("Coda piena. Gestisci le scansioni sul computer.");
    await tx.scansione.create({ data: { sessioneId: id, id: parsedId, barcode: parsedBarcode } });
  }
  return null;
}

export async function submitScan(db: PrismaClient, id: string, hash: string, barcode: string, requestId: string) {
  return db.$transaction(async (tx) => {
    const session = await tx.sessioneScansione.findFirst({
      where: { id, tokenHash: hash, scadeIl: { gt: new Date() } },
    });
    const admin = session && await tx.amministratore.findUnique({ where: { username: session.owner }, select: { id: true } });
    if (!session || !admin) throw new ScanningError("Sessione non valida, scaduta o revocata. Scansiona un nuovo QR.");
    return addScan(tx, id, barcode, requestId);
  });
}

export async function scanOperation(
  db: PrismaClient, owner: string, operation: ScanOperation,
  id: string, hash: string, barcode?: string, requestId?: string,
) {
  return db.$transaction(async (tx) => {
    const now = new Date();
    if (operation === "create") {
      await tx.sessioneScansione.deleteMany({ where: { scadeIl: { lte: now } } });
      if (await tx.sessioneScansione.count({ where: { owner } }) >= 5) {
        throw new ScanningError("Troppe sessioni aperte. Chiudi le sessioni precedenti o attendi la scadenza.");
      }
      const scadeIl = new Date(now.getTime() + 30 * 60_000);
      await tx.sessioneScansione.create({ data: { id, owner, tokenHash: hash, scadeIl } });
      return { expiresAt: scadeIl.toISOString() };
    }
    const session = await tx.sessioneScansione.findFirst({ where: { id, owner, tokenHash: hash } });
    if (!session) throw new ScanningError("Sessione non valida o revocata. Scansiona un nuovo QR.");
    if (operation === "close") {
      await tx.sessioneScansione.delete({ where: { id } });
      return null;
    }
    if (session.scadeIl <= now) throw new ScanningError("Sessione scaduta. Genera un nuovo QR sul computer.");
    if (operation === "add") {
      return addScan(tx, id, barcode, requestId);
    }
    if (operation === "remove") {
      await tx.scansione.deleteMany({ where: { sessioneId: id, id: z.uuid().parse(requestId) } });
      return null;
    }
    const scans = await tx.scansione.findMany({ where: { sessioneId: id }, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
    return scans.map((row) => ({ id: row.id, barcode: row.barcode, createdAt: row.createdAt.toISOString() }));
  });
}
