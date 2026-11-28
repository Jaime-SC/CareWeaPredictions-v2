import type { Page } from "@playwright/test";
import { BANKROLL, countActions, expect, grantWrites, test, useScenario, WRITE_PASSCODE } from "./fixtures";

const clp = (n: number) => new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(n);
const pickOfTheDay = (page: Page) => page.getByRole("region", { name: /Colo-Colo/ });
const moreHeading = (page: Page) => page.getByRole("heading", { name: /Más picks/ });

test("home: pick of the day, the rest of the list and the ticker", async ({ page }) => {
  await page.goto("/");
  const hero = pickOfTheDay(page);
  await expect(hero).toContainText("Pick del día · Primera División Chile");
  await expect(hero).toContainText("Colo-Colo o empate");
  await expect(hero).toContainText("1,22");
  await expect(hero.getByRole("meter", { name: "Probabilidad del modelo frente a la cuota" })).toHaveAttribute("aria-valuetext", /Modelo 91\s?%/);
  await expect(moreHeading(page)).toContainText("3");
  await expect(page.getByRole("listitem").filter({ hasText: "Arsenal vs Fulham" })).toContainText("Value");
  await expect(page.getByRole("heading", { name: "Partidos del día" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pausar cinta" })).toBeVisible();
});

test("filters live in the URL: country, league, date, and Back undoes them", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(moreHeading(page)).toBeVisible();

  await page.getByLabel("País o torneo").selectOption("Inglaterra");
  await expect(page).toHaveURL(/\?pais=Inglaterra$/);
  await expect(page.getByRole("heading", { name: /Arsenal/ })).toBeVisible();
  await expect(page.getByText("Colo-Colo vs Cobresal")).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(pickOfTheDay(page)).toBeVisible();

  await page.getByLabel("Liga").selectOption({ label: "La Liga" });
  await expect(page).toHaveURL(/\?liga=140$/);
  await expect(page.getByRole("heading", { name: /Real Madrid/ })).toBeVisible();

  // The shared link opens the same view.
  await page.goto("/?liga=140");
  await expect(page.getByRole("heading", { name: /Real Madrid/ })).toBeVisible();

  if (isMobile) {
    // Phones: the date lives in a Wheel Picker, which also answers to the keyboard.
    await page.getByRole("button", { name: /Fecha/ }).click();
    const wheel = page.getByRole("spinbutton", { name: "Fecha" });
    await wheel.focus();
    await wheel.press("End");
  } else {
    await page.getByText("Mañana", { exact: true }).click();
  }
  await expect(page).toHaveURL(/fecha=\d{4}-\d{2}-\d{2}/);
  await expect(page).toHaveURL(/liga=140/);
});

test("an unknown filter in the URL falls back to everything today", async ({ page }) => {
  await page.goto("/?pais=Narnia&liga=99999&fecha=1999-01-01");
  await expect(pickOfTheDay(page)).toBeVisible();
  await expect(page.getByLabel("País o torneo")).toHaveValue("");
});

test("empty day: says so, without a CTA to bet", async ({ page }) => {
  await useScenario(page, "empty");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sin picks seguros" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Registrar apuesta/ })).toHaveCount(0);
});

test("predict fails: error with Reintentar, which recovers once the engine answers", async ({ page }) => {
  await useScenario(page, "error");
  await page.goto("/");
  const alert = page.getByRole("alert").filter({ hasText: "No se pudieron cargar los picks" });
  await expect(alert).toBeVisible();
  await useScenario(page, "ok");
  await alert.getByRole("button", { name: "Reintentar" }).click();
  await expect(pickOfTheDay(page)).toBeVisible();
});

test("a pick already registered today shows as Registrada, with no register button", async ({ page }) => {
  await useScenario(page, "registered");
  await page.goto("/");
  const hero = pickOfTheDay(page);
  await expect(hero).toContainText("Registrada");
  await expect(hero.getByRole("button", { name: /Registrar apuesta/ })).toHaveCount(0);
});

async function openSheet(page: Page) {
  await page.goto("/");
  await pickOfTheDay(page).getByRole("button", { name: /Registrar apuesta/ }).click();
  return page.getByRole("dialog", { name: "Registrar apuesta" });
}

/** Desktop types the stake; the phone keeps the wheel on the suggested stake. Returns the stake. */
async function chooseStake(page: Page, isMobile: boolean) {
  const sheet = page.getByRole("dialog");
  await expect(page.getByRole("banner")).toContainText(`Bankroll${clp(BANKROLL)}`); // the suggestion needs the bankroll
  await expect(sheet.getByText(/^Sugerido/)).toBeVisible(); // its line moves the sheet: measure after it lands
  if (!isMobile) await sheet.getByLabel("Stake (CLP)").fill("5000");
  const shown = await sheet.locator("dt:text-is('Stake') + dd").innerText();
  return Number(shown.replace(/\D/g, ""));
}

test("register with Slide to Confirm: asks for the code once, debits, refreshes the header", async ({ page, isMobile }) => {
  const sheet = await openSheet(page);
  const unlock = page.getByRole("dialog", { name: "Código de escritura" });
  await unlock.getByLabel("Código").fill("wrong");
  await unlock.getByRole("button", { name: "Desbloquear" }).click();
  await expect(unlock).toContainText("Código incorrecto.");
  await unlock.getByLabel("Código").fill(WRITE_PASSCODE);
  await unlock.getByRole("button", { name: "Desbloquear" }).click();

  await expect(sheet).toBeVisible();
  const stake = await chooseStake(page, isMobile);
  await expect(sheet).toContainText(`Pago potencial${clp(Math.round(stake * 1.22))}`);

  // Drag the thumb all the way along the track.
  const thumb = sheet.getByRole("button", { name: /^Desliza para registrar/ });
  const track = await thumb.locator("..").boundingBox();
  const box = await thumb.boundingBox();
  if (!track || !box) throw new Error("slide not laid out");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width - 4, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();

  await expect(sheet.getByText("Registrada · pendiente")).toBeVisible();
  await expect(sheet).toContainText(`Se descontaron ${clp(stake)}`);
  await expect(page.getByRole("banner")).toContainText(`Bankroll${clp(BANKROLL - stake)}`);
});

test("register with the keyboard only, and a second submit is blocked", async ({ page, isMobile }) => {
  await grantWrites(page);
  const actions = countActions(page);
  const sheet = await openSheet(page);
  const stake = await chooseStake(page, isMobile);

  const thumb = sheet.getByRole("button", { name: /^Desliza para registrar.*Pulsa Enter/ });
  await thumb.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // the double submit
  await sheet.getByRole("button", { name: /Registrar sin deslizar|Registrando/ }).click({ force: true });

  await expect(sheet.getByText("Registrada · pendiente")).toBeVisible();
  await expect(page.getByRole("banner")).toContainText(`Bankroll${clp(BANKROLL - stake)}`);
  expect(actions).toHaveLength(1);
});

test("the single-pointer alternative registers without dragging (WCAG 2.5.7)", async ({ page }) => {
  await grantWrites(page);
  const sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Registrar sin deslizar" }).click();
  await expect(sheet.getByText("Registrada · pendiente")).toBeVisible();
});

test("stake must be greater than 0", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone's wheel only offers positive stakes");
  await grantWrites(page);
  const sheet = await openSheet(page);
  await sheet.getByLabel("Stake (CLP)").fill("0");
  await expect(sheet).toContainText("El stake debe ser un monto entero mayor a 0.");
  await expect(sheet.getByRole("button", { name: "Registrar sin deslizar" })).toBeDisabled();
});

test("duplicate ticket: nothing is debited", async ({ page }) => {
  await grantWrites(page);
  await useScenario(page, "duplicate");
  const sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Registrar sin deslizar" }).click();
  await expect(sheet.getByText("Ya estaba registrada")).toBeVisible();
  await expect(page.getByRole("banner")).toContainText(`Bankroll${clp(BANKROLL)}`);
});

test("saving fails: the stake goes back and the sheet says so", async ({ page }) => {
  await grantWrites(page);
  await useScenario(page, "record-error");
  const sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Registrar sin deslizar" }).click();
  await expect(sheet).toContainText("No se pudo registrar la apuesta. El stake volvió al bankroll.");
  await expect(page.getByRole("banner")).toContainText(`Bankroll${clp(BANKROLL)}`);
  await expect(sheet.getByRole("button", { name: "Registrar sin deslizar" })).toBeEnabled();
});

test("bankroll too short: refused before anything is saved", async ({ page }) => {
  await grantWrites(page);
  await useScenario(page, "insufficient");
  const sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Registrar sin deslizar" }).click();
  await expect(sheet).toContainText("El bankroll no alcanza para ese stake.");
});

test("a pick without value gets no CTA weight and the sheet says Kelly says no", async ({ page }) => {
  await grantWrites(page);
  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: "Real Madrid vs Getafe" });
  const button = row.getByRole("button", { name: /Registrar apuesta/ });
  await expect(button).toHaveAttribute("data-variant", "ghost");
  await button.click();
  await expect(page.getByRole("dialog")).toContainText("Sin value: Kelly sugiere no apostar");
});

test("without a bankroll the sheet warns instead of silently dropping the 2 % check", async ({ page }) => {
  await page.route("**/api/bankroll", (r) => r.fulfill({ status: 500, json: { success: false, error: "Error al leer la banca." } }));
  await grantWrites(page);
  const sheet = await openSheet(page);
  await expect(sheet).toContainText("Sin bankroll: no se puede calcular el 2 %");
  await expect(sheet.getByRole("button", { name: "Reintentar" })).toBeVisible();
});
