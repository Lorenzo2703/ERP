ALTER TABLE "Articolo" ADD COLUMN "barcode" TEXT;

CREATE TABLE "SessioneScansione" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "scadeIl" DATETIME NOT NULL
);

CREATE TABLE "Scansione" (
    "sessioneId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("sessioneId", "id"),
    CONSTRAINT "Scansione_sessioneId_fkey" FOREIGN KEY ("sessioneId") REFERENCES "SessioneScansione" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ProdottoCatalogo" (
    "barcode" TEXT NOT NULL PRIMARY KEY,
    "nome" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "unitaMisura" TEXT NOT NULL
);

CREATE INDEX "SessioneScansione_scadeIl_idx" ON "SessioneScansione"("scadeIl");
CREATE UNIQUE INDEX "Articolo_barcode_key" ON "Articolo"("barcode");
