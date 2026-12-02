"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/auth";
import { verifyPassword, tokenHash } from "@/lib/credentials";
import { loginSchema, type ActionResult } from "@/lib/validation";
import { useSupabase } from "@/lib/backend";
import { createClient } from "@/lib/server";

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
    const admin = await prisma.amministratore.findUnique({ where: { id: "admin" } });
    if (!admin) return { ok: false, message: "Amministratore non configurato. Esegui npm run admin:setup nel terminale." };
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
    await prisma.$transaction([
      prisma.amministratore.update({ where: { id: admin.id }, data: { tentativi: 0, bloccatoFino: null } }),
      prisma.sessione.deleteMany({ where: { scadeIl: { lte: new Date() } } }),
      prisma.sessione.create({ data: { tokenHash: tokenHash(token), amministratoreId: admin.id, scadeIl: expiration } }),
    ]);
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
    await client.auth.signOut();
    redirect("/accedi");
  }
  const { prisma } = await import("@/lib/prisma");
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await prisma.sessione.deleteMany({ where: { tokenHash: tokenHash(token) } });
  cookieStore.delete(SESSION_COOKIE);
  redirect("/accedi");
}
