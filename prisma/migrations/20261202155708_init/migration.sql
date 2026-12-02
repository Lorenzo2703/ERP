-- CreateTable
CREATE TABLE "Articolo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "codice" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "unitaMisura" TEXT NOT NULL,
    "quantitaMilli" INTEGER NOT NULL DEFAULT 0,
    "scortaMinimaMilli" INTEGER NOT NULL,
    "prezzoUnitarioCentesimi" INTEGER NOT NULL,
    "versione" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME
);

-- CreateTable
CREATE TABLE "Movimento" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "articoloId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "quantitaMilli" INTEGER NOT NULL,
    "giacenzaRisultanteMilli" INTEGER NOT NULL,
    "nota" TEXT,
    "codice" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "unitaMisura" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Movimento_articoloId_fkey" FOREIGN KEY ("articoloId") REFERENCES "Articolo" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Amministratore" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'admin',
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "tentativi" INTEGER NOT NULL DEFAULT 0,
    "bloccatoFino" DATETIME
);

-- CreateTable
CREATE TABLE "Sessione" (
    "tokenHash" TEXT NOT NULL PRIMARY KEY,
    "amministratoreId" TEXT NOT NULL,
    "scadeIl" DATETIME NOT NULL,
    CONSTRAINT "Sessione_amministratoreId_fkey" FOREIGN KEY ("amministratoreId") REFERENCES "Amministratore" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Articolo_codice_key" ON "Articolo"("codice");

-- CreateIndex
CREATE INDEX "Articolo_archivedAt_nome_idx" ON "Articolo"("archivedAt", "nome");

-- CreateIndex
CREATE INDEX "Movimento_createdAt_idx" ON "Movimento"("createdAt");

-- CreateIndex
CREATE INDEX "Movimento_articoloId_idx" ON "Movimento"("articoloId");

-- CreateIndex
CREATE UNIQUE INDEX "Amministratore_username_key" ON "Amministratore"("username");

-- CreateIndex
CREATE INDEX "Sessione_scadeIl_idx" ON "Sessione"("scadeIl");
