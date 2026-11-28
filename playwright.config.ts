import { defineConfig, devices } from "@playwright/test";
import { WRITE_PASSCODE } from "./e2e/data";

const PORT = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  // `next dev` compiles routes on first hit and serves every worker at once: navigations need headroom.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    // Windows target
    { name: "desktop-edge", use: { ...devices["Desktop Edge"], channel: undefined } },
    // Android target
    { name: "android-pixel", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Never reuse: a dev server started without these variables would read and write the real Neon.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      E2E_FIXTURES: "1", // server reads and writes go to e2e/data.ts (app/_server/source.ts)
      DATABASE_URL: "postgresql://offline:offline@127.0.0.1:9/offline", // anything that slips past still can't reach Neon
      FOOTBALL_API_KEY: "offline-e2e",
      APP_WRITE_PASSCODE: WRITE_PASSCODE,
    },
  },
});
