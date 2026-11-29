"use client";

import NumberFlow, { type Format } from "@number-flow/react";
import { cn } from "@/lib/utils";

/**
 * One headline number with its sample size beside it: with few bets a yield lies, so the n is never hidden.
 * NumberFlow's digits are separate nodes, so screen readers get `text` (the same value, formatted) instead.
 */
export function MetricTile({
  label,
  value,
  text,
  format,
  sample,
  note,
  tone,
  prefix,
}: {
  label: string;
  value: number | null;
  text: string;
  format: Format;
  sample: string;
  note: string;
  /** muted: the sample is too small to read the figure as a result. */
  tone?: "won" | "lost" | "muted";
  /** es-CL puts a currency sign before the minus ("$-500"): money passes its sign here and an absolute value. */
  prefix?: string;
}) {
  return (
    <div className="flex flex-col rounded-2xl border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 font-mono text-2xl tabular-nums md:text-3xl", tone === "won" && "text-won", tone === "lost" && "text-lost", tone === "muted" && "text-muted-foreground")}>
        <span className="sr-only">{text}</span>
        {value === null ? <span aria-hidden="true">—</span> : <NumberFlow aria-hidden="true" value={value} locales="es-CL" format={format} prefix={prefix} />}
      </dd>
      <dd className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">{sample}</dd>
      <dd className="mt-2 text-xs text-pretty text-muted-foreground">{note}</dd>
    </div>
  );
}
