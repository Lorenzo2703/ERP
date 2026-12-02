"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/auth";
import { tokenHash } from "@/lib/credentials";
import { useSupabase } from "@/lib/backend";
import { createClient } from "@/lib/server";
import { barcodeSchema } from "@/lib/validation";
import { catalogImportSchema, catalogProductSchema, pairingSchema, scanListSchema, scanOperation, submitScan, ScanningError, type ScanOperation } from "@/lib/scanning";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

async function scanResult<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof ScanningError) return { ok: false, message: error.message };
    if (error instanceof z.ZodError) return { ok: false, message: `Dati non validi: ${error.issues[0]?.message ?? "controlla i campi."}` };
    console.error("Operazione scansione non disponibile:", error instanceof Error ? error.name : "Errore sconosciuto");
    return { ok: false, message: "Scansione non disponibile. Controlla connessione, accesso e migrazione barcode del database." };
  }
}

async function execute<T>(work: (owner: string) => Promise<T>): Promise<Result<T>> {
  const user = await requireUser();
  return scanResult(() => work(user.username));
}

async function operation(owner: string, type: ScanOperation, id: string, hash: string, barcode?: string, requestId?: string): Promise<unknown> {
  if (!useSupabase) {
    return scanOperation((await import("@/lib/prisma")).prisma, owner, type, id, hash, barcode, requestId);
  }
  const client = await createClient();
  const response = await client.rpc("erp_scan_session", {
    p_operation: type, p_id: id, p_hash: hash, p_barcode: barcode ?? null, p_request_id: requestId ?? null,
  });
  if (response.error) {
    if (response.error.code === "P0001") throw new ScanningError(response.error.message);
    console.error("Errore servizio scansione:", response.error.code);
    throw new Error("Servizio scansione Supabase non disponibile.");
  }
  return response.data;
}

export async function createPairingAction() {
  return execute(async (owner) => {
    const id = randomUUID();
    const token = randomBytes(32).toString("hex");
    const data = await operation(owner, "create", id, tokenHash(token));
    const { expiresAt } = z.object({ expiresAt: z.string().datetime({ offset: true }) }).parse(data);
    return { id, token, expiresAt };
  });
}

export async function listScansAction(raw: unknown) {
  return execute(async (owner) => {
    const pairing = pairingSchema.parse(raw);
    return scanListSchema.parse(await operation(owner, "list", pairing.id, tokenHash(pairing.token)));
  });
}

export async function sendScanAction(raw: unknown) {
  return scanResult(async () => {
    const data = pairingSchema.extend({ barcode: barcodeSchema, requestId: z.uuid() }).parse(raw);
    if (!useSupabase) {
      await submitScan((await import("@/lib/prisma")).prisma, data.id, tokenHash(data.token), data.barcode, data.requestId);
      return null;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Configurazione Supabase mancante.");
    const client = createPublicClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const result = await client.rpc("erp_submit_scan", {
      p_id: data.id, p_hash: tokenHash(data.token), p_barcode: data.barcode, p_request_id: data.requestId,
    });
    if (result.error) {
      if (result.error.code === "P0001") throw new ScanningError(result.error.message);
      console.error("Invio scanner senza login non disponibile:", result.error.code);
      if (result.error.code === "PGRST202" || result.error.code === "42883") {
        throw new ScanningError("Scanner senza login non ancora abilitato. Applica la migrazione scanner pubblico su Supabase.");
      }
      throw new Error("Invio scanner non disponibile.");
    }
    return null;
  });
}

export async function removeScanAction(raw: unknown) {
  return execute(async (owner) => {
    const data = pairingSchema.extend({ requestId: z.uuid() }).parse(raw);
    await operation(owner, "remove", data.id, tokenHash(data.token), undefined, data.requestId);
    return null;
  });
}

export async function closePairingAction(raw: unknown) {
  return execute(async (owner) => {
    const data = pairingSchema.parse(raw);
    await operation(owner, "close", data.id, tokenHash(data.token));
    return null;
  });
}

export async function lookupBarcodeAction(raw: unknown) {
  return execute(async () => {
    const barcode = barcodeSchema.parse(raw);
    if (!useSupabase) {
      const { prisma } = await import("@/lib/prisma");
      const article = await prisma.articolo.findUnique({ where: { barcode } });
      if (article) return { kind: article.archivedAt ? "archived" as const : "article" as const, id: article.id, nome: article.nome };
      const product = await prisma.prodottoCatalogo.findUnique({ where: { barcode } });
      return { kind: "draft" as const, product };
    }
    const client = await createClient();
    const article = await client.from("Articolo").select("id,nome,archivedAt").eq("barcode", barcode).maybeSingle();
    if (article.error) throw new Error("Ricerca articolo non disponibile.");
    if (article.data) {
      const row = z.object({ id: z.string(), nome: z.string(), archivedAt: z.string().nullable() }).parse(article.data);
      return { kind: row.archivedAt ? "archived" as const : "article" as const, id: row.id, nome: row.nome };
    }
    const product = await client.from("ProdottoCatalogo").select("barcode,nome,categoria,unitaMisura").eq("barcode", barcode).maybeSingle();
    if (product.error) throw new Error("Catalogo prodotti non disponibile.");
    return { kind: "draft" as const, product: product.data ? catalogProductSchema.parse(product.data) : null };
  });
}

export async function importCatalogAction(raw: unknown) {
  return execute(async () => {
    const products = catalogImportSchema.parse(raw);
    if (useSupabase) {
      const client = await createClient();
      const result = await client.rpc("erp_import_catalog", { p_rows: products });
      if (result.error) {
        console.error("Importazione catalogo fallita:", result.error.code);
        throw new Error("Importazione catalogo non disponibile.");
      }
    } else {
      const { prisma } = await import("@/lib/prisma");
      await prisma.$transaction(products.map((product) => prisma.prodottoCatalogo.upsert({
        where: { barcode: product.barcode }, create: product, update: product,
      })));
    }
    return { count: products.length };
  });
}
