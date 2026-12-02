import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash || !/^[a-f0-9]{128}$/.test(hash)) {
    throw new Error("Hash delle credenziali non valido. Reimpostare l'amministratore.");
  }
  const candidate = await scrypt(password, salt, 64) as Buffer;
  return timingSafeEqual(Buffer.from(hash, "hex"), candidate);
}

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
