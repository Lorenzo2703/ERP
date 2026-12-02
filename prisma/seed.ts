import "dotenv/config";
import { createDatabase } from "../src/lib/database";
import { saveArticle } from "../src/lib/inventory";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL non configurato.");
const db = createDatabase(url);

const products = [
  ["AL-001", "Pasta di semola", "Alimentari", "conf", "48", "12", "1,80"],
  ["AL-002", "Farina tipo 00", "Alimentari", "kg", "8,5", "10", "1,40"],
  ["AL-003", "Olio extravergine", "Alimentari", "lt", "16,75", "5", "9,90"],
  ["AL-004", "Caffè macinato", "Alimentari", "conf", "0", "6", "4,50"],
  ["BV-001", "Acqua naturale", "Bevande", "conf", "32", "8", "3,20"],
  ["BV-002", "Succo di arancia", "Bevande", "lt", "4", "4", "2,90"],
  ["CS-001", "Sapone mani", "Cura personale", "pz", "18", "5", "2,40"],
  ["CS-002", "Dentifricio", "Cura personale", "pz", "3", "5", "3,10"],
  ["CA-001", "Detersivo bucato", "Casa", "lt", "12,5", "4", "4,80"],
  ["CA-002", "Sacchetti rifiuti", "Casa", "conf", "25", "6", "2,60"],
] as const;

try {
  for (const [codice, nome, categoria, unitaMisura, quantita, scortaMinima, prezzoUnitario] of products) {
    if (await db.articolo.findUnique({ where: { codice } })) continue;
    await saveArticle(db, { codice, nome, categoria, unitaMisura, quantita, scortaMinima, prezzoUnitario });
  }
  console.log("Seed completato: 10 articoli di esempio; dati esistenti conservati.");
} finally {
  await db.$disconnect();
}
