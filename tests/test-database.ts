import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "../src/lib/database";

export async function testDatabase() {
  const directory = mkdtempSync(join(tmpdir(), "magazzino-test-"));
  const url = `file:${join(directory, "test.db")}`;
  const db = createDatabase(url);
  const migrations = join(process.cwd(), "prisma", "migrations");
  for (const name of readdirSync(migrations).filter((name) => name !== "migration_lock.toml").sort()) {
    const sql = readFileSync(join(migrations, name, "migration.sql"), "utf8");
    for (const statement of sql.split(";").filter((part) => part.trim())) {
      await db.$executeRawUnsafe(statement);
    }
  }
  return {
    db, url,
    async close() { await db.$disconnect(); rmSync(directory, { recursive: true }); },
  };
}
