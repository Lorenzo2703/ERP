"use server";

import { randomBytes } from "node:crypto";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/auth";
import { verifyPassword, tokenHash } from "@/lib/credentials";
import { loginSchema, type ActionResult } from "@/lib/validation";
import { useSupabase } from "@/lib/backend";
import { createClient } from "@/lib/server";
import { writeAudit } from "@/lib/audit";

export async function login(raw: unknown): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Compila username e password correttamente." };
  if (useSupabase) {
    try {
      const client = await createClient();
      const { error } = await client.auth.signInWithPassword({
        email: parsed.data.username, password: parsed.data.password,
      });
      if (error) return { ok: false, message: "Email o password non corrette, oppure accesso temporaneamente limitato." };
      const admin = await client.rpc("erp_is_admin");
      if (admin.error) {
        console.error("Verifica amministratore Supabase non disponibile:", admin.error.code);
        await client.auth.signOut();
        return { ok: false, message: `Verifica accesso Supabase non disponibile (${admin.error.code}). Controlla lo stato del progetto e la cache dello schema API.` };
      }
      if (admin.data !== true) {
        await client.auth.signOut();
        return { ok: false, message: "Accesso non autorizzato." };
      }
      const audit = await client.rpc("erp_log_auth", { p_action: "ACCESSO" });
      if (audit.error) {
        console.error("Registrazione accesso non disponibile:", audit.error.code);
        await client.auth.signOut();
        return { ok: false, message: "Registrazione accesso non disponibile. Riprova." };
      }
      return { ok: true, message: "Accesso effettuato." };
    } catch {
      return { ok: false, message: "Accesso non disponibile. Controlla la configurazione e riprova." };
    }
  }
  const { prisma } = await import("@/lib/prisma");
  const cookieStore = await cookies();
  let token: string;
  let expiration: Date;
  try {
    const admin = await prisma.amministratore.findUnique({ where: { username: parsed.data.username } });
    if (!admin) return { ok: false, message: "Username o password non corretti." };
    if (admin.bloccatoFino && admin.bloccatoFino > new Date()) {
      return { ok: false, message: "Troppi tentativi. Riprova tra 15 minuti." };
    }
    const validPassword = await verifyPassword(parsed.data.password, admin.passwordHash);
    if (parsed.data.username !== admin.username || !validPassword) {
      const failed = await prisma.amministratore.update({
        where: { id: admin.id },
        data: { tentativi: { increment: 1 } },
      });
      if (failed.tentativi >= 5) {
        await prisma.amministratore.update({
          where: { id: admin.id },
          data: { tentativi: 0, bloccatoFino: new Date(Date.now() + 15 * 60_000) },
        });
      }
      return { ok: false, message: "Username o password non corretti." };
    }
    token = randomBytes(32).toString("hex");
    expiration = new Date(Date.now() + 8 * 60 * 60_000);
    await prisma.$transaction(async (tx) => {
      await tx.amministratore.update({ where: { id: admin.id }, data: { tentativi: 0, bloccatoFino: null } });
      await tx.sessione.deleteMany({ where: { scadeIl: { lte: new Date() } } });
      await tx.sessione.create({ data: { tokenHash: tokenHash(token), amministratoreId: admin.id, scadeIl: expiration } });
      await writeAudit(tx, admin, "ACCESSO", "Accesso effettuato");
    });
  } catch (error) {
    console.error("Errore autenticazione:", error instanceof Error ? error.name : "Errore sconosciuto");
    return { ok: false, message: "Accesso non disponibile. Controlla il database e riprova." };
  }
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    expires: expiration, path: "/",
  });
  return { ok: true, message: "Accesso effettuato." };
}

export async function logout() {
  if (useSupabase) {
    const client = await createClient();
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError && !isAuthSessionMissingError(userError)) throw new Error("Verifica sessione non disponibile.");
    if (user) {
      const audit = await client.rpc("erp_log_auth", { p_action: "USCITA" });
      if (audit.error) throw new Error("Registrazione uscita non disponibile.");
    }
    const { error } = await client.auth.signOut();
    if (error) throw new Error("Uscita non riuscita.");
    redirect("/accedi");
  }
  const { prisma } = await import("@/lib/prisma");
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await prisma.$transaction(async (tx) => {
    const session = await tx.sessione.findUnique({
      where: { tokenHash: tokenHash(token) },
      include: { amministratore: true },
    });
    if (session && session.scadeIl > new Date()) {
      await writeAudit(tx, session.amministratore, "USCITA", "Uscita effettuata");
    }
    await tx.sessione.deleteMany({ where: { tokenHash: tokenHash(token) } });
  });
  cookieStore.delete(SESSION_COOKIE);
  redirect("/accedi");
}
