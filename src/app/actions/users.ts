"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { useSupabase } from "@/lib/backend";
import { createClient } from "@/lib/server";
import { hashPassword } from "@/lib/credentials";
import { writeAudit } from "@/lib/audit";
import type { ActionResult } from "@/lib/validation";
import { Prisma } from "@/generated/prisma/client";

const localUserSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(12, "Usa almeno 12 caratteri per la password.").max(128),
});

export async function addUserAction(raw: unknown): Promise<ActionResult> {
  const actor = await requireUser();
  try {
    if (useSupabase) {
      const { id } = z.object({ id: z.uuid() }).parse(raw);
      const client = await createClient();
      const { error } = await client.rpc("erp_add_user", { p_user_id: id });
      if (error?.code === "23505") return { ok: false, message: "Questo utente ha già accesso." };
      if (error?.message === "Utente Auth non trovato.") return { ok: false, message: error.message };
      if (error) throw new Error("Autorizzazione utente non disponibile.");
    } else {
      const { username, password } = localUserSchema.parse(raw);
      const passwordHash = await hashPassword(password);
      const { prisma } = await import("@/lib/prisma");
      await prisma.$transaction(async (tx) => {
        const user = await tx.amministratore.create({ data: { id: randomUUID(), username, passwordHash } });
        await writeAudit(tx, actor, "UTENTE_AGGIUNTO", username, user.id);
      });
    }
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, message: "Controlla i dati: username obbligatorio (massimo 60 caratteri) e password di 12–128 caratteri, oppure UUID Supabase valido." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Nome utente già presente." };
    }
    console.error("Creazione utente non riuscita:", error instanceof Error ? error.name : "Errore sconosciuto");
    return { ok: false, message: "Utente non aggiunto. Verifica le migrazioni del database e riprova." };
  }
  revalidatePath("/utenti");
  revalidatePath("/attivita");
  return { ok: true, message: "Utente aggiunto con pieni permessi amministrativi." };
}
