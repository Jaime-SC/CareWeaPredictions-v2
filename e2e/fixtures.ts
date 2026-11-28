import { test as base, type Page } from "@playwright/test";

export { expect } from "@playwright/test";

export const BANKROLL_OK = { success: true, settings: { totalBankroll: 512_350, currency: "CLP" } };
export const QUOTA_OK = { success: true, date: "2026-11-28", used: 38, limit: 100, remaining: 62, fromHeaders: true };

/** Answer the header's GETs with fixtures so no test reaches Neon or API-Football. Tests can re-route to override. */
export async function mockShellApis(page: Page, { bankroll = BANKROLL_OK, quota = QUOTA_OK } = {}) {
  await page.route("**/api/bankroll", (r) => r.fulfill({ json: bankroll }));
  await page.route("**/api/quota*", (r) => r.fulfill({ json: quota }));
}

export const test = base.extend<{ shellApis: void }>({
  shellApis: [async ({ page }, use) => {
    await mockShellApis(page);
    await use();
  }, { auto: true }],
});
