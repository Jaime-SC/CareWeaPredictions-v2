import { expect, test } from "./fixtures";

test("home renders in dark mode by default", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Picks seguros");
  await expect(page.locator("html")).toHaveClass(/dark/);
});
