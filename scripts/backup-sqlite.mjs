import Database from "better-sqlite3";
import { closeSync, openSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

const [source, destination] = process.argv.slice(2);
if (!source || !destination || process.argv.length !== 4) {
  console.error("Uso: node scripts/backup-sqlite.mjs <database> <nuovo-backup.db>");
  process.exit(1);
}
const db = new Database(resolve(source), { readonly: true, fileMustExist: true });
let reserved = false;
let completed = false;
try {
  closeSync(openSync(resolve(destination), "wx", 0o600));
  reserved = true;
  await db.backup(resolve(destination));
  const backup = new Database(resolve(destination), { readonly: true, fileMustExist: true });
  try {
    if (backup.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("Verifica integrità fallita");
  } finally {
    backup.close();
  }
  completed = true;
  console.log("Backup SQLite completato e verificato.");
} finally {
  db.close();
  if (reserved && !completed) unlinkSync(resolve(destination));
}
