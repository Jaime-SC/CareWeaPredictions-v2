"use client";

import { Bar } from "@/components/charts/bar";
import { BarChart } from "@/components/charts/bar-chart";
import { BarXAxis } from "@/components/charts/bar-x-axis";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip } from "@/components/charts/tooltip";

const pct0 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

// Neutral ink, two lightness steps: the pair reads apart without hue, and each bar carries its value as text.
const INK = "color-mix(in srgb, var(--foreground) 70%, transparent)";
const FAINT = "color-mix(in srgb, var(--muted-foreground) 40%, transparent)";

/**
 * Two bars per category, in percent (0–100): what happened against what the model or the market expected.
 * The chart is drawn for eyes only (aria-hidden): the caller always renders the same numbers as a table.
 */
export function CompareBars({ data, a, b }: { data: { label: string; a: number; b: number }[]; a: string; b: string }) {
  const rows = data.map((d) => ({ mercado: d.label, [a]: Math.round(d.a * 10) / 10, [b]: Math.round(d.b * 10) / 10 }));
  return (
    <>
      <p className="flex gap-4 text-xs text-muted-foreground" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: INK }} />
          {a}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-muted-foreground/50" style={{ background: FAINT }} />
          {b}
        </span>
      </p>
      {/* Phones: a minimum width per category and a sideways scroll, so the labels never overlap. */}
      <div aria-hidden="true" className="-mx-4 mt-2 overflow-x-auto px-4">
        <div className="h-60 md:h-72" style={{ minWidth: `${Math.max(16, data.length * 6.5)}rem` }}>
        <BarChart data={rows} xDataKey="mercado" aspectRatio="" className="h-full" margin={{ left: 8, right: 8, top: 16, bottom: 32 }}>
          <Grid horizontal />
          <Bar dataKey={a} fill={INK} lineCap="round" showValue valueLabelFormatter={(v) => pct0.format(v)} valueLabelColor="var(--background)" valueLabelPosition="top" />
          <Bar dataKey={b} fill={FAINT} lineCap="round" showValue valueLabelFormatter={(v) => pct0.format(v)} valueLabelColor="var(--foreground)" valueLabelPosition="top" />
          <BarXAxis />
          <ChartTooltip />
        </BarChart>
        </div>
      </div>
    </>
  );
}
