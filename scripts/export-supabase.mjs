import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const source = process.argv[2];
if (!source || process.argv.length !== 3) {
  console.error("Uso: node scripts/export-supabase.mjs <backup-sqlite>");
  process.exit(1);
}
const output = resolve("supabase-import.sql");
const db = new Database(resolve(source), { readonly: true, fileMustExist: true });

function literal(value) {
  if (value === null) return "NULL";
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Intero SQLite non valido.");
    return String(value);
  }
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Testo SQLite non valido.");
  return `'${value.replaceAll("'", "''")}'`;
}

function timestamp(value) {
  if (value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error("Data SQLite non valida.");
  return date.toISOString();
}

try {
  if (db.pragma("integrity_check", { simple: true }) !== "ok" || db.pragma("foreign_key_check").length) {
    throw new Error("Il backup SQLite non supera i controlli di integrità.");
  }
  const articles = db.prepare('select * from "Articolo" order by id').all();
  const movements = db.prepare('select * from "Movimento" order by id').all();
  const hasCatalog = !!db.prepare("select 1 from sqlite_master where type='table' and name='ProdottoCatalogo'").get();
  const catalog = hasCatalog ? db.prepare('select * from "ProdottoCatalogo" order by barcode').all() : [];
  const articleColumns = ["id", "codice", "nome", "categoria", "unitaMisura", "quantitaMilli",
    "scortaMinimaMilli", "prezzoUnitarioCentesimi", "versione", "updatedAt", "archivedAt"];
  if (db.pragma('table_info("Articolo")').some((column) => column.name === "barcode")) articleColumns.push("barcode");
  const movementColumns = ["id", "articoloId", "tipo", "quantitaMilli", "giacenzaRisultanteMilli",
    "nota", "codice", "nome", "unitaMisura", "createdAt"];
  const lines = [
    "-- Dati riservati: non condividere o aggiungere al controllo versione.",
    "begin;",
    "set local standard_conforming_strings = on;",
    'lock table public."Articolo", public."Movimento" in access exclusive mode;',
    `do $$ begin if exists (select 1 from public."Articolo") or exists (select 1 from public."Movimento") then raise exception 'Importazione annullata: destinazione non vuota'; end if; end $$;`,
  ];
  if (hasCatalog) lines.push(
    'lock table public."ProdottoCatalogo" in access exclusive mode;',
    `do $$ begin if exists (select 1 from public."ProdottoCatalogo") then raise exception 'Importazione annullata: catalogo destinazione non vuoto'; end if; end $$;`,
  );
  function append(table, columns, rows, dates) {
    for (const row of rows) {
      const values = columns.map((column) => literal(dates.includes(column) ? timestamp(row[column]) : row[column]));
      lines.push(`insert into public."${table}" (${columns.map((column) => `"${column}"`).join(", ")}) values (${values.join(", ")});`);
    }
  }
  append("Articolo", articleColumns, articles, ["updatedAt", "archivedAt"]);
  append("Movimento", movementColumns, movements, ["createdAt"]);
  if (hasCatalog) append("ProdottoCatalogo", ["barcode", "nome", "categoria", "unitaMisura"], catalog, []);
  lines.push(`do $$ begin if (select count(*) from public."Articolo") <> ${articles.length} or (select count(*) from public."Movimento") <> ${movements.length} then raise exception 'Conteggi non corrispondenti'; end if; end $$;`, "commit;", "");
  writeFileSync(output, lines.join("\n"), { flag: "wx", mode: 0o600 });
  console.log(`Esportati ${articles.length} articoli, ${movements.length} movimenti e ${catalog.length} prodotti catalogo in supabase-import.sql. Nessuna credenziale o sessione esportata.`);
} finally {
  db.close();
}
