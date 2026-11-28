import { expect, test, useScenario } from "./fixtures";

test("history: grouped by day, every state with icon and word, P&L summary and curve", async ({ page }) => {
  await page.goto("/historial");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Historial");

  for (const [day, text, state] of [
    [/28 nov/i, "Colo-Colo vs Cobresal", "Pendiente"],
    [/27 nov/i, "Palestino vs Ñublense", "Ganada"],
    [/27 nov/i, "Everton vs Iquique", "Perdida"],
    [/26 nov/i, "Unión vs Audax", "Nula"],
    [/25 nov/i, "Combinada · 2 selecciones", "Ganada"],
  ] as const) {
    const section = page.getByRole("region", { name: day });
    await expect(section.getByRole("listitem").filter({ hasText: text }).first()).toContainText(state);
  }
  await expect(page.getByRole("listitem").filter({ hasText: "Palestino" }).first()).toContainText("+$2.000");
  await expect(page.getByRole("listitem").filter({ hasText: "Everton" }).first()).toContainText("−$4.000");
  await expect(page.getByRole("listitem").filter({ hasText: "Unión" }).first()).toContainText("Stake devuelto");

  // Won 2.000 + 1.900, lost 4.000: −100 net over three settled days.
  await expect(page.getByText("Ganancia neta").locator("..")).toContainText("−$100");
  await expect(page.getByRole("figure")).toContainText("Ganancia acumulada (CLP)");
  await expect(page.getByRole("figure").locator("svg").first()).toBeVisible();
});

test("history: empty state points back to the picks", async ({ page }) => {
  await useScenario(page, "empty");
  await page.goto("/historial");
  await expect(page.getByRole("heading", { name: "Sin apuestas registradas" })).toBeVisible();
  await page.getByRole("link", { name: "Ver picks del día" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("history: database down shows an error with Reintentar", async ({ page }) => {
  await useScenario(page, "error");
  await page.goto("/historial");
  const alert = page.getByRole("alert").filter({ hasText: "No se pudo cargar el historial" });
  await expect(alert).toBeVisible();
  await useScenario(page, "ok");
  await alert.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("region", { name: /27 nov/i })).toBeVisible();
});
