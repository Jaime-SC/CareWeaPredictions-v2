/**
 * The one CLP format for the UI: Intl es-CL, whole pesos, "$5.000".
 * lib/utils.formatCLP ("$5.000 CLP") stays for the frozen backend; the UI never uses it.
 * `CLP` is also the `format` prop for <NumberFlow locales="es-CL">.
 */
export const CLP = { style: "currency", currency: "CLP", maximumFractionDigits: 0 } as const satisfies Intl.NumberFormatOptions;

export const clp = new Intl.NumberFormat("es-CL", CLP);

export const pct = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1 });
export const signedPct = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1, signDisplay: "always" });
/** Odds always with two decimals, "1,85": they line up in tabular columns. */
export const odds = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Kickoffs and days are read in Chile time, wherever the device is. */
const TZ = "America/Santiago";
const kickoffTime = new Intl.DateTimeFormat("es-CL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** "20:30" in Chile time; "—" when the API sent no usable date. */
export const kickoffAt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : kickoffTime.format(d);
};
/** "sáb 28 nov" for a civil YYYY-MM-DD date (noon UTC keeps it on the same day in Chile). */
const dayFmt = new Intl.DateTimeFormat("es-CL", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
export const civilDay = (date: string) => dayFmt.format(new Date(`${date}T12:00:00Z`));
