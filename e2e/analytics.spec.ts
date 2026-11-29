import { expect, test, useScenario } from "./fixtures";

// Fixtures (e2e/data.ts): "ok" = 120 singles over ~90 days, "thin" = the 5-ticket history, plus "empty" and "error".

test.describe("stats", () => {
  test("metrics with their sample size, the P&L curve and the market table", async ({ page }) => {
    await page.goto("/stats");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stats");
    for (const label of ["Ganancia neta", "Yield", "ROI sobre bankroll", "Acierto"]) {
      await expect(page.locator("dt", { hasText: label }).locator("..")).toContainText(/liquidadas|ganadas/);
    }
    await expect(page.locator("dt", { hasText: "Yield" }).locator("..")).toContainText("n = 119 liquidadas");
    await expect(page.getByRole("status").filter({ hasText: "Muestra insuficiente" })).toHaveCount(0);
    await expect(page.getByRole("figure").filter({ hasText: "Evolución" })).toContainText(/días liquidados/); // sr-only summary

    const table = page.getByRole("table", { name: /Rendimiento por mercado/ });
    await expect(table.getByRole("row", { name: /Doble oportunidad/ })).toBeVisible();
    await expect(table.getByRole("row", { name: /Córners/ })).toContainText("Heurístico");
    await expect(table.getByRole("row", { name: /1X2/ })).not.toContainText("Heurístico");
  });

  test("the period lives in the URL and Back undoes it", async ({ page }) => {
    await page.goto("/stats");
    const period = page.getByRole("navigation", { name: "Periodo" });
    await expect(period.getByRole("link", { name: "Todo" })).toHaveAttribute("aria-current", "page");
    await period.getByRole("link", { name: "7 días" }).click();
    await expect(page).toHaveURL(/\/stats\?periodo=7$/);
    await expect(period.getByRole("link", { name: "7 días" })).toHaveAttribute("aria-current", "page");
    // ~10 settled bets in a week: below the minimum, so its own state shows.
    await expect(page.getByRole("status").filter({ hasText: "Muestra insuficiente" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/stats$/);
    await expect(period.getByRole("link", { name: "Todo" })).toHaveAttribute("aria-current", "page");
  });

  test("a short history shows 'muestra insuficiente', not the empty state", async ({ page }) => {
    await useScenario(page, "thin");
    await page.goto("/stats");
    await expect(page.getByRole("status").filter({ hasText: "Muestra insuficiente" })).toContainText("3 de 30 liquidadas");
    await expect(page.locator("dt", { hasText: "Ganancia neta" }).locator("..")).toContainText("−$100");
  });

  test("empty and error", async ({ page }) => {
    await useScenario(page, "empty");
    await page.goto("/stats");
    await expect(page.getByRole("heading", { name: "Sin apuestas registradas" })).toBeVisible();
    await useScenario(page, "error");
    await page.reload();
    const alert = page.getByRole("alert").filter({ hasText: "No se pudieron cargar las estadísticas" });
    await expect(alert).toBeVisible();
    await useScenario(page, "ok");
    await alert.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByRole("table", { name: /Rendimiento por mercado/ })).toBeVisible();
  });
});

test.describe("salud", () => {
  test("readiness rings with the value beside them, calibration and the checklist", async ({ page }) => {
    await page.goto("/salud");
    await expect(page.getByRole("img", { name: /^CLV: 40 de 30 cierres/ })).toBeAttached();
    await expect(page.getByRole("img", { name: /^Yield: 119 de 300 apuestas/ })).toBeAttached();
    const clv = page.locator("dt", { hasText: "CLV" }).first().locator("..");
    await expect(clv).toContainText("60");
    await expect(clv).toContainText("Pasa");
    await expect(page.getByRole("table", { name: /Calibración por mercado/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Drawdown máximo" })).toBeVisible();
    // The verdict leads the page; below 300 settled, sample-bound criteria wait instead of failing.
    await expect(page.getByText(/criterios pasan/)).toContainText("Mantén el stake conservador");
    const checklist = page.getByRole("region", { name: "Antes de subir el stake" });
    await expect(checklist.getByRole("listitem").filter({ hasText: "Yield" })).toContainText("Sin muestra suficiente");
    await expect(checklist.getByRole("listitem").filter({ hasText: "Drawdown" })).toContainText("Pasa");
  });

  test("thin, empty and error states", async ({ page }) => {
    await useScenario(page, "thin");
    await page.goto("/salud");
    await expect(page.getByRole("status").filter({ hasText: "Muestra insuficiente" })).toContainText("3 de 30 liquidadas");
    await useScenario(page, "empty");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Sin apuestas liquidadas" })).toBeVisible();
    await useScenario(page, "error");
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "No se pudo calcular la salud del modelo" })).toBeVisible();
  });
});

test.describe("equipos", () => {
  test("debounced search in ?q=, profile with form and home/away splits, Back undoes it", async ({ page, isMobile }) => {
    await page.goto("/equipos");
    await page.getByRole("searchbox", { name: "Buscar equipo" }).fill("colo");
    await expect(page).toHaveURL(/\/equipos\?q=colo$/);
    const results = page.getByRole("navigation", { name: "Resultados" });
    await expect(results.getByRole("link")).toHaveCount(1);

    await results.getByRole("link", { name: /Colo-Colo/ }).click();
    await expect(page).toHaveURL(/\?q=colo&equipo=2323$/);
    const team = page.getByRole("article", { name: "Colo-Colo" });
    await expect(team.getByRole("region", { name: "Forma reciente" })).toContainText("Ganó 2–0");
    await expect(team.getByRole("region", { name: "Forma reciente" })).toContainText("Perdió 0–1");
    await expect(team.getByRole("table", { name: /local y de visita/ })).toContainText("Goles a favor (prom.)");

    // Phones: list, then detail on its own. Desktop: side by side.
    await (isMobile ? expect(results).toBeHidden() : expect(results).toBeVisible());
    await page.goBack();
    await expect(page).toHaveURL(/\/equipos\?q=colo$/);
    await expect(results).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/equipos$/);
    await expect(page.getByRole("searchbox", { name: "Buscar equipo" })).toHaveValue("");

    if (isMobile) {
      await page.goto("/equipos?q=colo&equipo=2323");
      await page.getByRole("link", { name: "Todos los equipos" }).click();
      await expect(page).toHaveURL(/\/equipos\?q=colo$/);
      await expect(results).toBeVisible();
    }
  });

  test("few matches is its own state; no match and error are not", async ({ page }) => {
    await page.goto("/equipos?equipo=2326");
    await expect(page.getByRole("status").filter({ hasText: "Muestra insuficiente" })).toContainText("3 de 10 partidos");
    await page.goto("/equipos?equipo=999999");
    await expect(page.getByRole("status").filter({ hasText: "No se encontró ese equipo" })).toBeVisible();
    await page.goto("/equipos?q=zzz");
    await expect(page.getByRole("heading", { name: "Ningún equipo coincide" })).toBeVisible();
    await useScenario(page, "error");
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "No se pudieron cargar los equipos" })).toBeVisible();
  });
});
