import { createHmac } from "node:crypto";
import { test as base, type Page } from "@playwright/test";
import { BANKROLL, type Scenario, WRITE_PASSCODE } from "./data";

export { expect } from "@playwright/test";
export { BANKROLL, WRITE_PASSCODE } from "./data";

export const BANKROLL_OK = { success: true, settings: { totalBankroll: BANKROLL, currency: "CLP" } };
export const QUOTA_OK = { success: true, date: "2026-11-28", used: 38, limit: 100, remaining: 62, fromHeaders: true };

/**
 * Browser side: the header's GETs answer with fixtures and any other /api call fails loudly, so no
 * test reaches Neon or API-Football. Server side (picks, history, the bet action) is e2e/data.ts.
 * Tests can re-route to override; later routes win.
 */
export async function mockShellApis(page: Page, { bankroll = BANKROLL_OK, quota = QUOTA_OK } = {}) {
  await page.route("**/api/**", (r) => r.abort("blockedbyclient"));
  await page.route("**/api/bankroll", (r) => r.fulfill({ json: bankroll }));
  await page.route("**/api/quota*", (r) => r.fulfill({ json: quota }));
}

/** Picks the server-side fixture scenario for this test's requests. */
export async function useScenario(page: Page, scenario: Scenario) {
  await page.context().addCookies([{ name: "e2e-scenario", value: scenario, domain: "localhost", path: "/" }]);
}

/** The cookie the passcode would set (app/_server/access.ts), for tests that aren't about unlocking. */
export async function grantWrites(page: Page) {
  const value = createHmac("sha256", WRITE_PASSCODE).update("cwp-write-v1").digest("hex");
  await page.context().addCookies([{ name: "cwp-write", value, domain: "localhost", path: "/", httpOnly: true, sameSite: "Strict" }]);
}

/** Server Action calls are POSTs carrying a Next-Action header. */
export function countActions(page: Page) {
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.headers()["next-action"]) calls.push(req.url());
  });
  return calls;
}

export const test = base.extend<{ shellApis: void }>({
  shellApis: [
    async ({ page }, use) => {
      await mockShellApis(page);
      await use();
    },
    { auto: true },
  ],
});
