import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const ROUTES = [
  ["/", "Picks seguros"],
  ["/historial", "Historial"],
  ["/stats", "Stats"],
  ["/salud", "Salud del modelo"],
  ["/equipos", "Equipos"],
  ["/equipos?equipo=Colo-Colo", "Equipos"],
] as const;

for (const theme of ["dark", "light"] as const) {
  for (const [path, heading] of ROUTES) {
    test(`${path} renders cleanly in ${theme}: no errors, no serious axe violations`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && !m.text().includes("blockedbyclient") && errors.push(m.text()));
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      // Motion off: axe must see final colours, not a frame mid-fade.
      await page.emulateMedia({ reducedMotion: "reduce" });

      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      await page.waitForLoadState("networkidle");

      // Polled: Motion keeps opacity fades under reduced motion, so one scan can land mid-fade. Real violations persist.
      const blocking = async () => {
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      };
      await expect.poll(blocking, { timeout: 8_000, intervals: [500, 1_000] }).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test("/lab is dev-only: 404 in a production build", async ({ page }) => {
  const res = await page.goto("/lab");
  expect(res?.status()).toBe(404);
});
