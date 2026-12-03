import "server-only";
import { z } from "zod";
import { requireUser } from "./auth";
import { useSupabase } from "./backend";
import { createClient } from "./server";

export const activityLabels: Record<string, string> = {
  ACCESSO: "Accesso",
  USCITA: "Uscita",
  ARTICOLO_CREATO: "Articolo creato",
  ARTICOLO_MODIFICATO: "Articolo modificato",
  ARTICOLO_ARCHIVIATO: "Articolo archiviato",
  CARICO: "Carico",
  SCARICO: "Scarico",
  UTENTE_AGGIUNTO: "Utente aggiunto",
};

const userListSchema = z.array(z.object({ id: z.string(), username: z.string() }));
const activityListSchema = z.array(z.object({
  id: z.string(),
  username: z.string(),
  azione: z.string(),
  dettagli: z.string(),
  createdAt: z.string(),
}));

export async function getUsers() {
  await requireUser();
  if (useSupabase) {
    const client = await createClient();
    const { data, error } = await client.rpc("erp_list_users");
    if (error) throw new Error("Elenco utenti non disponibile. Verifica la migrazione utenti e registro attività.");
    return userListSchema.parse(data);
  }
  const { prisma } = await import("./prisma");
  return prisma.amministratore.findMany({ select: { id: true, username: true }, orderBy: { username: "asc" } });
}

export async function getActivity() {
  await requireUser();
  if (useSupabase) {
    const client = await createClient();
    const { data, error } = await client.from("RegistroAttivita").select("id,username,azione,dettagli,createdAt")
      .order("createdAt", { ascending: false }).order("id", { ascending: false }).limit(200);
    if (error) throw new Error("Registro attività non disponibile. Verifica la migrazione utenti e registro attività.");
    return activityListSchema.parse(data);
  }
  const { prisma } = await import("./prisma");
  const rows = await prisma.registroAttivita.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 });
  return rows.map(({ id, username, azione, dettagli, createdAt }) => ({ id, username, azione, dettagli, createdAt: createdAt.toISOString() }));
}
