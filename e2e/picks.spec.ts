import { chileDateOffset } from "@/lib/utils";
import type { Page } from "@playwright/test";
import { BANKROLL, countActions, expect, grantWrites, mockShellApis, test, useScenario, WRITE_PASSCODE } from "./fixtures";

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
    await expect(page).toHaveURL(new RegExp(`fecha=${chileDateOffset(4)}`));
  } else {
    await expect(page.getByRole("group", { name: "Fecha" }).getByRole("radio")).toHaveCount(5);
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
  // A third try, in one step inside the page: on a production build the first submit may already be done and
  // the button gone. A disabled button ignores .click(), like a real tap; an enabled one would show up in `actions`.
  await sheet.evaluate((el) => [...el.querySelectorAll("button")].find((b) => /Registrar sin deslizar|Registrando/.test(b.textContent ?? ""))?.click());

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

// F3 follow-ups closed in F4.

test("the sheet shows the pick's context and reads the bankroll's own risk cap", async ({ page, isMobile }) => {
  await page.route("**/api/bankroll", (r) => r.fulfill({ json: { success: true, settings: { totalBankroll: BANKROLL, maxRiskSingle: 0.05 } } }));
  await grantWrites(page);
  const sheet = await openSheet(page);
  await expect(sheet.getByRole("meter", { name: "Probabilidad del modelo frente a la cuota" })).toHaveAttribute("aria-valuetext", /implica/);
  await expect(sheet).toContainText("Value +11");
  await expect(sheet).toContainText("tope 5 % del bankroll");
  if (!isMobile) {
    await sheet.getByLabel("Stake (CLP)").fill("20000"); // 3,9 %: over the default 2 %, under this row's 5 %
    await expect(sheet).not.toContainText("Sobre el");
  }
});

test("pick of the day explains why it leads, and Value and Kelly in place", async ({ page }) => {
  await page.goto("/");
  const help = pickOfTheDay(page).getByText("Por qué este pick y cómo leerlo");
  await help.click();
  await expect(pickOfTheDay(page)).toContainText("más probabilidad según el modelo, no el de más value");
  await expect(pickOfTheDay(page)).toContainText("Kelly");
});

test("a pick without real odds is marked, gets no CTA weight and no Kelly stake", async ({ page }) => {
  await grantWrites(page);
  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: "Huachipato vs Everton" });
  await expect(row).toContainText("Cuota estimada");
  await expect(row).not.toContainText("Value +");
  await expect(row.getByRole("button", { name: /Registrar apuesta/ })).toHaveAttribute("data-variant", "ghost");
  await row.getByRole("button", { name: /Registrar apuesta/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Sin cuota real: Kelly no aplica.");
});

test("a slow first load says the day is being calculated", async ({ page }) => {
  test.slow(); // the scenario holds the picks 20 s
  // F4 left the View Transition TimeoutError "mitigated, unverified": a 20 s Suspense resolve must not raise it.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("blockedbyclient") && errors.push(m.text()));
  await useScenario(page, "slow");
  await page.goto("/", { waitUntil: "commit" }); // "load" only fires once the stream is done
  await expect(page.getByRole("status").filter({ hasText: "Calculando el día" })).toBeVisible({ timeout: 18_000 }); // hydration + 4 s, slower under parallel load
  await expect(pickOfTheDay(page)).toBeVisible({ timeout: 40_000 });
  // Leaving while the day is still calculating: the navigation must not wait on, or abort, a transition.
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.getByRole("status").filter({ hasText: "Calculando el día" })).toBeVisible({ timeout: 18_000 });
  await page.getByRole("link", { name: "Historial", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Historial");
  expect(errors.filter((e) => /TimeoutError|transition/i.test(e))).toEqual([]);
});

test("an empty day offers the next one; the ticker pause is a real button", async ({ page }) => {
  await useScenario(page, "empty");
  await page.goto("/");
  await page.getByRole("link", { name: "Ver mañana" }).click();
  await expect(page).toHaveURL(/\?fecha=\d{4}-\d{2}-\d{2}$/);
  await useScenario(page, "ok");
  await page.goto("/");
  const pause = page.getByRole("button", { name: "Pausar cinta" });
  await expect(pause).toHaveAttribute("data-variant", "outline");
  await pause.click();
  await expect(page.getByRole("button", { name: "Reanudar cinta" })).toHaveAttribute("aria-pressed", "true");
});

test("two tabs registering the same pick at once: only one goes through", async ({ page, context, isMobile }) => {
  // One pick per project, and never the pick of the day: the in-flight lock is per server, shared by parallel tests.
  const match = isMobile ? "Real Madrid vs Getafe" : "Arsenal vs Fulham";
  await useScenario(page, "slow-record");
  await grantWrites(page);
  const other = await context.newPage(); // same context: same cookies, and the shell mocks are per page
  await mockShellApis(other);
  const sheets = [];
  for (const p of [page, other]) {
    await p.goto("/");
    await p.getByRole("listitem").filter({ hasText: match }).getByRole("button", { name: /Registrar apuesta/ }).click();
    const sheet = p.getByRole("dialog", { name: "Registrar apuesta" });
    await expect(sheet.getByRole("button", { name: "Registrar sin deslizar" })).toBeEnabled();
    sheets.push(sheet);
  }
  await Promise.all(sheets.map((s) => s.getByRole("button", { name: "Registrar sin deslizar" }).click()));
  const texts = await Promise.all(
    sheets.map(async (s) => {
      await expect(s.getByText(/Registrada · pendiente|ya se está registrando/)).toBeVisible();
      return s.innerText();
    }),
  );
  expect(texts.filter((t) => t.includes("Registrada · pendiente"))).toHaveLength(1);
  expect(texts.filter((t) => t.includes("ya se está registrando"))).toHaveLength(1);
});
