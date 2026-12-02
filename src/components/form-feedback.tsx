"use client";

import { toast } from "sonner";
import type { ActionResult } from "@/lib/validation";

export async function performAction(work: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await work();
  } catch (error) {
    console.error("Invio del modulo non riuscito:", error instanceof Error ? error.name : "Errore sconosciuto");
    return { ok: false, message: "Invio non riuscito. Verifica la connessione o accedi nuovamente, poi riprova." };
  }
}

export function notify(result: ActionResult) {
  if (!result.ok) { toast.error(result.message); return; }
  toast.success(result.message);
  if (result.warning) toast.warning(result.warning, { duration: 7000 });
}

export function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive" role="alert">{message}</p> : null;
}
