import { defineConfig, devices } from "@playwright/test";
if (!process.env.E2E_DATABASE_URL) throw new Error("Avvia i test con npm run test:e2e.");

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: "./tests/browser/setup.ts",
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3107", trace: "retain-on-failure" },
  webServer: {
    command: `npm run ${process.env.E2E_PRODUCTION ? "start" : "dev"} -- --port 3107`,
    url: "http://127.0.0.1:3107/accedi",
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: process.env.E2E_DATABASE_URL },
  },
});
