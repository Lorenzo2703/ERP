import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { createDatabase } from "../../src/lib/database";
import { hashPassword } from "../../src/lib/credentials";

export default async function setup() {
  const url = process.env.E2E_DATABASE_URL;
  const password = process.env.E2E_PASSWORD;
  if (!url || !password) throw new Error("Configurazione test browser mancante.");
  const env = { ...process.env, DATABASE_URL: url };
  execFileSync(process.execPath, [join("node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], { env, stdio: "pipe" });
  execFileSync(process.execPath, [join("node_modules", "tsx", "dist", "cli.mjs"), join("prisma", "seed.ts")], { env, stdio: "pipe" });
  const db = createDatabase(url);
  try {
    await db.amministratore.create({ data: { id: "admin", username: "browser-admin", passwordHash: await hashPassword(password) } });
  } finally {
    await db.$disconnect();
  }
}
