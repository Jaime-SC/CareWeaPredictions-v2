/**
 * The one CLP format for the UI: Intl es-CL, whole pesos, "$5.000".
 * lib/utils.formatCLP ("$5.000 CLP") stays for the frozen backend; the UI never uses it.
 * `CLP` is also the `format` prop for <NumberFlow locales="es-CL">.
 */
export const CLP = { style: "currency", currency: "CLP", maximumFractionDigits: 0 } as const satisfies Intl.NumberFormatOptions;

export const clp = new Intl.NumberFormat("es-CL", CLP);

/** "+$2.000" / "−$4.000" (true minus sign) / "$0". */
export const signedClp = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${clp.format(Math.abs(n))}`;

/** Percentage points, for the gap between two probabilities: "+3,6 pp" (true minus sign). */
const pp1 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
export const pp = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${pp1.format(Math.abs(v * 100))} pp`;

export const pct = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1 });
/** "+11%" / "−2,6%" (true minus sign, like pp and signedClp) / "0%". Same `.format()` shape as an Intl formatter. */
export const signedPct = {
  format: (v: number) => {
    const abs = pct.format(Math.abs(v));
    return abs === pct.format(0) ? abs : `${v > 0 ? "+" : "−"}${abs}`;
  },
};

/**
 * Axis ticks: "$5 K", "$20 K", "−$1,5 M". ICU's es data writes "K" for 4 digits and "k" for 5–6,
 * so one axis mixed both; the compact symbol is upper-cased once here.
 */
const clpCompactFmt = new Intl.NumberFormat("es-CL", { ...CLP, notation: "compact", maximumFractionDigits: 1 });
export const clpCompact = (v: number) =>
  (v < 0 ? "−" : "") + clpCompactFmt.formatToParts(Math.abs(v)).map((p) => (p.type === "compact" ? p.value.toUpperCase() : p.value)).join("");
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
