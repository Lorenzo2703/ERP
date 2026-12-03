import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createDatabase } from "../src/lib/database";
import { hashPassword } from "../src/lib/credentials";

async function hiddenPassword(label: string): Promise<string> {
  if (!stdin.isTTY) throw new Error("Usa un terminale interattivo per impostare la password.");
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let password = "";
    const finish = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stdout.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\u0003") { finish(); reject(new Error("Operazione annullata.")); return; }
        if (char === "\r" || char === "\n") { finish(); resolve(password); return; }
        if (char === "\u007f" || char === "\b") password = password.slice(0, -1);
        else if (char >= " ") password += char;
      }
    };
    stdin.on("data", onData);
  });
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL non configurato.");
const db = createDatabase(url);
try {
  const rl = createInterface({ input: stdin, output: stdout });
  const username = (await rl.question("Username amministratore: ")).trim();
  rl.close();
  if (!username || username.length > 60) throw new Error("Username obbligatorio, massimo 60 caratteri.");
  const password = await hiddenPassword("Password (6-128 caratteri, input nascosto): ");
  const confirmation = await hiddenPassword("Conferma password: ");
  if (password.length < 6 || password.length > 128) throw new Error("La password deve avere da 6 a 128 caratteri.");
  if (password !== confirmation) throw new Error("Le password non coincidono.");
  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.sessione.deleteMany({ where: { amministratoreId: "admin" } }),
    db.amministratore.upsert({
      where: { id: "admin" },
      create: { id: "admin", username, passwordHash },
      update: { username, passwordHash, tentativi: 0, bloccatoFino: null },
    }),
  ]);
  console.log("Amministratore principale configurato. Le sue sessioni precedenti sono state revocate; gli altri account sono conservati.");
} finally {
  await db.$disconnect();
}
