"use client";

import { curveMonotoneX } from "d3-shape";
import { useMemo } from "react";
import { Grid } from "@/components/charts/grid";
import { Line, LineChart } from "@/components/charts/line-chart";
import { ChartTooltip } from "@/components/charts/tooltip";
import { XAxis } from "@/components/charts/x-axis";
import { YAxis } from "@/components/charts/y-axis";
import { CLP } from "@/components/format";

const clpCompact = new Intl.NumberFormat("es-CL", { ...CLP, notation: "compact", maximumFractionDigits: 1 });

/** Cumulative P&L, not the raw bankroll: a 0-based y axis would flatten a ±5 % swing. */
export function PnlChart({ points }: { points: { date: string; pnl: number }[] }) {
  // Civil dates at noon UTC stay on the same calendar day in Chile. `cero` draws the break-even line.
  const data = useMemo(() => points.map((p) => ({ date: new Date(`${p.date}T12:00:00Z`), pnl: p.pnl, cero: 0 })), [points]);
  return (
    // Fixed height, not an aspect ratio: on a 390 px phone a ratio squashes the curve to a sliver.
    <div className="h-56 md:h-72">
      <LineChart data={data} aspectRatio="" className="h-full" margin={{ left: 56, right: 8, top: 24, bottom: 32 }}>
        <Grid horizontal />
        <Line dataKey="cero" stroke="var(--muted-foreground)" strokeWidth={1} dashFromIndex={0} dashArray="4 4" animate={false} />
        {/* monotone: money never overshoots between data points. Neutral ink: state colors stay out of charts. */}
        <Line dataKey="pnl" curve={curveMonotoneX} stroke="color-mix(in srgb, var(--foreground) 70%, transparent)" />
        <YAxis numTicks={4} formatValue={(v) => clpCompact.format(v)} />
        <XAxis />
        <ChartTooltip />
      </LineChart>
    </div>
  );
}
