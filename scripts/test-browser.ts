import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "magazzino-browser-"));
try {
  const child = spawn(process.execPath, [
    join("node_modules", "@playwright", "test", "cli.js"), "test", ...process.argv.slice(2),
  ], {
    stdio: "inherit",
    env: {
      ...process.env,
      ERP_BACKEND: "sqlite",
      E2E_DATABASE_URL: `file:${join(directory, "browser.db")}`,
      E2E_PASSWORD: randomBytes(20).toString("hex"),
    },
  });
  process.exitCode = await new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  rmSync(directory, { recursive: true, maxRetries: 10, retryDelay: 200 });
}
