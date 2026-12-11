import { defineConfig } from "@playwright/test";
import { baseURL, freshDataDir, localDataDir, localPort, managedLocal, viewport } from "./e2e/target";

// Playwright's failure snapshots can expose password input values.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
const seed = freshDataDir ? "npm run db:migrate && npm run db:seed" : "npm run db:seed -- --reset";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL, browserName: "chromium", viewport, serviceWorkers: "block",
    actionTimeout: 15_000, navigationTimeout: 60_000,
  },
  webServer: managedLocal ? {
    command: `${seed} && npm exec -- tsx e2e/seed.ts && npm exec -- next dev --hostname 127.0.0.1 --port ${localPort}`,
    url: baseURL + "/login",
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: "",
      PGLITE_DATA_DIR: localDataDir,
      APP_BASE_URL: baseURL,
      FORESTIX_MODE: "OFFLINE",
      DEMO_SHOW_PASSWORD: "false",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  } : undefined,
});
