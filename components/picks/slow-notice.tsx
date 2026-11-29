"use client";

import { Hourglass } from "lucide-react";
import { useEffect, useState } from "react";

/** After this long the skeleton alone reads as "stuck"; the day's first run can take minutes. */
const SLOW_MS = 4000;

/**
 * Shown inside the picks skeleton once the wait passes a few seconds: the first prediction of the day
 * calls API-Football under a 10-per-minute limit, and nothing on screen said that work was happening.
 */
export function SlowNotice() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <p role="status" className="mt-4 min-h-5 text-sm text-muted-foreground">
      {slow && (
        <span className="flex items-start gap-2 text-pretty">
          <Hourglass aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Calculando el día… La primera consulta del día puede tardar unos minutos: el motor revisa cada partido y la API limita las consultas por minuto.
        </span>
      )}
    </p>
  );
}
