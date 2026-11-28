/**
 * The one CLP format for the UI: Intl es-CL, whole pesos, "$5.000".
 * lib/utils.formatCLP ("$5.000 CLP") stays for the frozen backend; the UI never uses it.
 * `CLP` is also the `format` prop for <NumberFlow locales="es-CL">.
 */
export const CLP = { style: "currency", currency: "CLP", maximumFractionDigits: 0 } as const satisfies Intl.NumberFormatOptions;

export const clp = new Intl.NumberFormat("es-CL", CLP);
