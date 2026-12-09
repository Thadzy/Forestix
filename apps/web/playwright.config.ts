import { defineConfig } from "@playwright/test";
import { baseURL, managedLocal, viewport } from "./e2e/target";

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
    // db:seed --reset runs the repository reset and migrations before seeding.
    command: "npm run db:seed -- --reset && npm exec -- tsx e2e/seed.ts && npm exec -- next dev --hostname 127.0.0.1 --port 3100",
    url: baseURL + "/login",
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: "",
      PGLITE_DATA_DIR: ".data/e2e",
      APP_BASE_URL: baseURL,
      FORESTIX_MODE: "OFFLINE",
      DEMO_SHOW_PASSWORD: "false",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  } : undefined,
});
