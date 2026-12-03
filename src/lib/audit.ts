import type { Prisma } from "../generated/prisma/client";

export type AuditActor = { id: string; username: string };

export function writeAudit(
  tx: Prisma.TransactionClient,
  actor: AuditActor | undefined,
  azione: string,
  dettagli: string,
  entitaId?: string,
) {
  return tx.registroAttivita.create({
    data: { actorId: actor?.id, username: actor?.username ?? "Sistema", azione, dettagli, entitaId },
  });
}
