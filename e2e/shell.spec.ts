import { expect, mockShellApis, test } from "./fixtures";

const ROUTES = [
  ["/historial", "Historial", "Historial"],
  ["/stats", "Stats", "Stats"],
  ["/salud", "Salud del modelo", "Salud del modelo"],
  ["/equipos", "Equipos", "Equipos"],
  ["/", "Inicio", "Picks seguros"],
] as const;

test("navigates every route from the Dock (desktop) or the bottom bar (Android)", async ({ page, isMobile }) => {
  await page.goto("/");
  const nav = page.locator(`nav[data-nav="${isMobile ? "bar" : "dock"}"]`);
  await expect(nav).toBeVisible();
  await expect(page.locator(`nav[data-nav="${isMobile ? "dock" : "bar"}"]`)).toBeHidden();

  for (const [href, label, heading] of ROUTES) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(page).toHaveURL(href);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  }

  if (isMobile) {
    // Touch targets ≥ 44 px.
    for (const box of await nav.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
  }
});

test("theme: dark by default on a cold load, toggle persists across reloads", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);

  await page.getByRole("button", { name: "Cambiar tema" }).click();
  await expect(html).toHaveClass(/light/);

  // next-themes' inline script sets the class before first paint: check right at DOMContentLoaded.
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await html.getAttribute("class")).toMatch(/\blight\b/);
  await expect(html).not.toHaveClass(/\bdark\b/);

  await page.getByRole("button", { name: "Cambiar tema" }).click();
  await expect(html).toHaveClass(/dark/);
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await html.getAttribute("class")).toMatch(/\bdark\b/);
});

test("header shows bankroll in CLP and the quota island", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header).toContainText("Bankroll$512.350");
  await expect(header.getByRole("button", { name: /^API 62\/100 · consultas libres hoy\W+1 aviso, ver todos$/ })).toBeVisible();
});

test("header warns on low quota", async ({ page }) => {
  await page.unrouteAll();
  await mockShellApis(page, { quota: { success: true, date: "2026-11-28", used: 92, limit: 100, remaining: 8, fromHeaders: true } });
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("button", { name: /^API 8\/100 · quedan pocas consultas/ })).toBeVisible();
});

test("header says the quota is unsynced instead of showing placeholder numbers", async ({ page }) => {
  await page.unrouteAll();
  await mockShellApis(page, { quota: { success: true, date: "2026-11-28", used: 0, limit: 100, remaining: 100, fromHeaders: false } });
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("button", { name: /^API sin sincronizar hoy/ })).toBeVisible();
  await expect(page.getByRole("banner")).not.toContainText("100/100");
});

test("header still renders when /api/bankroll and /api/quota fail", async ({ page }) => {
  await page.unrouteAll();
  await page.route("**/api/bankroll", (r) => r.fulfill({ status: 500, json: { success: false, error: "Error al leer la banca." } }));
  await page.route("**/api/quota*", (r) => r.abort("failed"));
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: /CareWeaPredictions/ })).toBeVisible();
  await expect(header.getByRole("button", { name: "Bankroll no disponible. Reintentar" })).toBeVisible();
  await expect(header.getByRole("button", { name: /^API sin datos/ })).toBeVisible();
  await expect(header.getByRole("button", { name: "Cambiar tema" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Picks seguros");
});

test("manifest is served and valid, icons resolve", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  expect(res.headers()["content-type"]).toContain("application/manifest+json");
  const m = await res.json();
  expect(m).toMatchObject({ name: "CareWeaPredictions", start_url: "/", display: "standalone", theme_color: "#1B4532", background_color: "#0B1C14" });
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const icon of m.icons) {
    const img = await request.get(icon.src);
    expect(img.ok(), icon.src).toBe(true);
    expect(img.headers()["content-type"]).toBe("image/png");
  }
});

test("install prompt shows on beforeinstallprompt and stays away once dismissed", async ({ page }) => {
  await page.goto("/");
  const hydrated = page.getByRole("button", { name: "Cambiar tema" }); // rendered only after mount
  await expect(hydrated).toBeVisible();
  const fire = () =>
    page.evaluate(() => {
      const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => {},
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      });
      window.dispatchEvent(e);
    });
  await fire();
  const card = page.getByRole("complementary", { name: "Instalar la app" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Ahora no" }).click();
  await expect(card).toBeHidden();

  await page.reload();
  await expect(hydrated).toBeVisible();
  await fire();
  await page.waitForTimeout(300);
  await expect(card).toBeHidden();
});

test("install prompt still shows when beforeinstallprompt fires before hydration", async ({ page }) => {
  // DOMContentLoaded runs before React hydrates: only the inline script in the layout is listening.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => {},
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(e);
    });
  });
  await page.goto("/");
  await expect(page.getByRole("complementary", { name: "Instalar la app" })).toBeVisible();
});
