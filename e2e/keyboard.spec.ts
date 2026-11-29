import type { Page } from "@playwright/test";
import { expect, grantWrites, test } from "./fixtures";

/** Where focus is, whether it shows, and which region holds it. */
const focusInfo = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      label: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`,
      region: (el.closest("header") ? "header" : el.closest("#contenido") ? "main" : el.closest("nav") ? "nav" : "other") as "header" | "main" | "nav" | "other",
      ring: (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none",
      visible: r.width > 0 && r.height > 0,
    };
  });

for (const theme of ["dark", "light"] as const) {
  test(`Tab walks header → content → nav with a visible focus ring on every stop (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    for (const path of ["/", "/stats", "/salud", "/equipos?equipo=2323", "/historial"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const order = { header: 0, main: 1, nav: 2, other: 3 } as const;
      let last = 0;
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        const f = await focusInfo(page);
        if (!f) break; // wrapped past the last stop
        if (i === 0) {
          expect(f.label, `${path}: first stop`).toContain("Saltar al contenido");
          continue;
        }
        expect.soft(f.ring, `${path}: no focus ring on ${f.label}`).toBe(true);
        expect.soft(f.visible, `${path}: focus on an invisible ${f.label}`).toBe(true);
        if (f.region === "other") continue; // sheet portals, install prompt
        expect(order[f.region], `${path}: ${f.label} (${f.region}) after a later region`).toBeGreaterThanOrEqual(last);
        last = order[f.region];
        if (f.region === "nav" && i > 3) {
          // Shift+Tab steps back the same way.
          await page.keyboard.press("Shift+Tab");
          expect((await focusInfo(page))?.region).not.toBe("nav");
          break;
        }
      }
      expect(last, `${path}: never reached the nav`).toBe(2);
    }
  });
}

test("skip link jumps past the header", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Saltar al contenido" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  expect((await focusInfo(page))?.region).toBe("main");
});

test("Escape closes the register sheet and focus goes back to its button", async ({ page }) => {
  await grantWrites(page);
  await page.goto("/");
  const trigger = page.getByRole("region", { name: /Colo-Colo/ }).getByRole("button", { name: /Registrar apuesta/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Registrar apuesta" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("the stake wheel answers to the arrow keys", async ({ page, isMobile }) => {
  test.skip(!isMobile, "desktop types the stake; the wheel is the phone's control");
  await grantWrites(page);
  await page.goto("/");
  await page.getByRole("region", { name: /Colo-Colo/ }).getByRole("button", { name: /Registrar apuesta/ }).click();
  const wheel = page.getByRole("dialog").getByRole("spinbutton").first();
  await wheel.focus();
  const before = Number(await wheel.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowUp");
  await expect(wheel).not.toHaveAttribute("aria-valuenow", String(before));
  await page.keyboard.press("ArrowDown");
  await expect(wheel).toHaveAttribute("aria-valuenow", String(before));
});
