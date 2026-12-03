"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { archiveArticle, databaseError, recordMovement, saveArticle } from "@/lib/inventory";
import type { ActionResult } from "@/lib/validation";
import { useSupabase } from "@/lib/backend";
import { archiveCloudArticle, recordCloudMovement, saveCloudArticle } from "@/lib/supabase-inventory";

const identitySchema = z.object({ id: z.string().min(1), versione: z.number().int().nonnegative() });

function refresh() {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/articoli");
  revalidatePath("/movimenti");
  revalidatePath("/statistiche");
  revalidatePath("/attivita");
}

function failure(error: unknown): ActionResult {
  if (error instanceof z.ZodError) {
    return { ok: false, message: "Controlla i campi del modulo.", fields: z.flattenError(error).fieldErrors };
  }
  const message = databaseError(error);
  if (message) return { ok: false, message };
  console.error("Errore operazione magazzino:", error instanceof Error ? error.name : "Errore sconosciuto");
  return { ok: false, message: "Operazione non salvata. Controlla il database e riprova." };
}

export async function saveArticleAction(raw: unknown, identity?: unknown): Promise<ActionResult> {
  const user = await requireUser();
  let result;
  try {
    const parsedIdentity = identity === undefined ? undefined : identitySchema.parse(identity);
    result = useSupabase ? await saveCloudArticle(raw, parsedIdentity) : await saveArticle((await import("@/lib/prisma")).prisma, raw, parsedIdentity, user);
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { ok: true, message: identity ? "Articolo aggiornato." : "Articolo creato.", warning: result.warning };
}

export async function movementAction(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  let result;
  try {
    result = useSupabase ? await recordCloudMovement(raw) : await recordMovement((await import("@/lib/prisma")).prisma, raw, user);
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { ok: true, message: "Movimento registrato.", warning: result.warning };
}

export async function archiveAction(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const identity = identitySchema.parse(raw);
    if (useSupabase) await archiveCloudArticle(identity.id, identity.versione);
    else await archiveArticle((await import("@/lib/prisma")).prisma, identity.id, identity.versione, user);
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { ok: true, message: "Articolo archiviato. Lo storico è conservato." };
}
