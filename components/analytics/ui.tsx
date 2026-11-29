import { ChartColumn } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * A filter that lives in the URL as plain links: Back undoes it, and it works before hydration.
 * `aria-current` marks the active one for screen readers; the fill and bold weight mark it for eyes.
 */
export function SegmentedLinks({ label, options, current, className }: { label: string; options: { href: string; label: string; value: string }[]; current: string; className?: string }) {
  return (
    <nav aria-label={label} className={className}>
      <p className="mb-1.5 text-xs text-muted-foreground">{label}</p>
      <ul className="flex rounded-lg border bg-card p-1">
        {options.map((o) => (
          <li key={o.value} className="flex-1 md:flex-none">
            <Link
              href={o.href}
              scroll={false}
              aria-current={o.value === current ? "page" : undefined}
              className={cn(
                "grid h-9 place-items-center rounded-md px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                o.value === current ? "bg-accent font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * "Muestra insuficiente" is its own state, not an empty one: there is data, there is just too little of it
 * to judge. Shows how far along the sample is, so it reads as "keep going", not as "broken".
 */
export function SampleState({ title, have, need, unit, note, inset, className }: { title: string; have: number; need: number; unit: string; note: string; inset?: boolean; className?: string }) {
  return (
    // `inset` inside another card: a tinted strip instead of a second bordered card.
    <div role="status" className={cn("flex gap-4", inset ? "rounded-xl bg-pending/14 p-4" : "rounded-2xl border border-dashed bg-card p-5", className)}>
      <ChartColumn aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-pending" />
      <div className="min-w-0">
        <h2 className="font-semibold text-balance">{title}</h2>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{note}</p>
        <p className="mt-3 flex items-center gap-3 text-sm">
          <span className="font-mono tabular-nums">
            {have} de {need} {unit}
          </span>
          <span aria-hidden="true" className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-pending" style={{ width: `${Math.min(100, (have / need) * 100)}%` }} />
          </span>
        </p>
      </div>
    </div>
  );
}

/** A section heading in the scoreboard face, with a one-line note under it. */
export function SectionHead({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <>
      <h2 id={id} className="font-display text-display-sm uppercase">
        {title}
      </h2>
      {note && <p className="mt-2 max-w-[30rem] text-sm text-pretty text-muted-foreground">{note}</p>}
    </>
  );
}

/** Tiles, a chart and a table: the shapes every analytics screen loads into. */
export function AnalyticsSkeleton({ label, tiles = 4 }: { label: string; tiles?: number }) {
  return (
    <div aria-busy="true" aria-label={label}>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: tiles }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-4 h-72 rounded-2xl md:h-88" />
      <Skeleton className="mt-12 h-10 w-64" />
      <Skeleton className="mt-6 h-64 rounded-2xl" />
    </div>
  );
}
