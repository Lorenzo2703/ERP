import "server-only";
import { createDatabase } from "./database";

const globalDatabase = globalThis as typeof globalThis & {
  database?: ReturnType<typeof createDatabase>;
};

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL non configurato. Consultare il README.");
}

export const prisma =
  globalDatabase.database ?? createDatabase(process.env.DATABASE_URL);

if (process.env.NODE_ENV !== "production") globalDatabase.database = prisma;
