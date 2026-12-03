import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { tokenHash } from "./credentials";
import { useSupabase } from "./backend";
import { createClient } from "./server";

export const SESSION_COOKIE = "magazzino-sessione";

export async function currentUser() {
  if (useSupabase) {
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return null;
    const result = await client.rpc("erp_is_admin");
    if (result.error) {
      console.error("Verifica amministratore Supabase non disponibile:", result.error.code);
      throw new Error("Verifica autorizzazione Supabase temporaneamente non disponibile.");
    }
    if (result.data !== true) return null;
    return { id: user.id, username: user.email ?? "Amministratore" };
  }
  const { prisma } = await import("./prisma");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await prisma.sessione.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { amministratore: { select: { id: true, username: true } } },
  });
  return session && session.scadeIl > new Date() ? session.amministratore : null;
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/accedi");
  return user;
}
