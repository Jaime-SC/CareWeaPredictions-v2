import { defineConfig, devices } from "@playwright/test";
import { WRITE_PASSCODE } from "./e2e/data";

const PORT = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  // A production build (next build + next start), not next dev: no on-demand compiles, default timeouts hold.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    // Windows target. Bundled Chromium with Edge's viewport and UA: Edge is the same Blink engine (F6 decision).
    { name: "desktop-edge", use: { ...devices["Desktop Edge"], channel: undefined } },
    // Android target
    { name: "android-pixel", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // E2E_BUILD builds into .next-e2e, the only production build allowed to read fixtures (next.config.ts).
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Never reuse: a server started without these variables would read and write the real Neon.
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      E2E_BUILD: "1",
      E2E_FIXTURES: "1", // server reads and writes go to e2e/data.ts (app/_server/source.ts)
      DATABASE_URL: "postgresql://offline:offline@127.0.0.1:9/offline", // anything that slips past still can't reach Neon
      DIRECT_URL: "postgresql://offline:offline@127.0.0.1:9/offline", // .env.local holds the real ones; process env wins
      FOOTBALL_API_KEY: "offline-e2e",
      FOOTBALL_DATA_API_KEY: "offline-e2e",
      GROQ_API_KEY: "offline-e2e",
      APP_WRITE_PASSCODE: WRITE_PASSCODE,
    },
  },
});
