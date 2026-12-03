CREATE TABLE "RegistroAttivita" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT,
    "username" TEXT NOT NULL,
    "azione" TEXT NOT NULL,
    "entitaId" TEXT,
    "dettagli" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "RegistroAttivita_createdAt_id_idx" ON "RegistroAttivita"("createdAt", "id");
