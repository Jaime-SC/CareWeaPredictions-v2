import { ChevronRight } from "lucide-react";
import type { DayMatch, SafePick } from "@/app/_server/source";
import { kickoffAt as time, odds as oddsFmt, signedPct } from "@/components/format";
import { SlowNotice } from "@/components/picks/slow-notice";
import { expectedValue, fairOdds } from "@/components/picks/pick-math";
import { RegisterButton } from "@/components/picks/register";
import { ProbabilityBar } from "@/components/probability-bar";
import { StatusBadge } from "@/components/status-badge";
import { TickerPause } from "@/components/ticker-pause";
import { BorderBeam } from "@/components/ui/border-beam";
import { Marquee } from "@/components/ui/marquee";
import { Skeleton } from "@/components/ui/skeleton";

/** Value is the expected return at these odds: model × odds − 1. Below zero, the market prices it better. */
function ValueBadge({ pick }: { pick: SafePick }) {
  // Estimated odds come from the model itself: a "value" against them means nothing.
  if (fairOdds(pick)) return <StatusBadge kind="void">Cuota estimada</StatusBadge>;
  const ev = expectedValue(pick);
  return <StatusBadge kind={ev > 0 ? "value" : "risk"}>Value {signedPct.format(ev)}</StatusBadge>;
}

function Action({ pick, registered, primary }: { pick: SafePick; registered: boolean; primary?: boolean }) {
  return registered ? <StatusBadge kind="pending">Registrada</StatusBadge> : <RegisterButton pick={pick} primary={primary} />;
}

export function PickHero({ pick, registered }: { pick: SafePick; registered: boolean }) {
  const [home, away] = pick.matchLabel.split(" vs ");
  return (
    <section aria-labelledby="pick-del-dia" className="mt-8 grid gap-4 md:grid-cols-[1fr_20rem]">
      <div className="rounded-2xl border bg-card">
        <div className="relative overflow-hidden rounded-[inherit] p-5 md:p-7">
          <BorderBeam size={120} duration={9} colorFrom="var(--brand-accent)" colorTo="var(--pending)" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Pick del día · {pick.leagueName}</span>
            <span className="font-mono tabular-nums">{time(pick.kickoff)}</span>
          </div>
          <h2 id="pick-del-dia" className="mt-5 font-display text-display-sm text-balance uppercase sm:text-display md:text-display-lg">
            {home}
            {away && (
              <span className="block text-muted-foreground">
                <span className="sr-only">contra </span>
                {away}
              </span>
            )}
          </h2>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4">
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-xs text-muted-foreground">Mercado</dt>
              <dd className="mt-1 text-lg font-medium text-pretty">{pick.marketLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Cuota</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums">{oddsFmt.format(pick.odds)}</dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <ValueBadge pick={pick} />
            <Action pick={pick} registered={registered} primary />
          </div>
          <PickHelp fair={fairOdds(pick)} />
        </div>
      </div>
      <ProbabilityBar model={pick.modelProbability} odds={pick.odds} className="self-start" />
    </section>
  );
}

/** Why this one leads, and what Value and Kelly mean, one tap away instead of in a manual. */
function PickHelp({ fair }: { fair: boolean }) {
  return (
    <details className="group mt-5 border-t pt-4 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
        Por qué este pick y cómo leerlo
      </summary>
      <dl className="mt-2 grid max-w-[65ch] gap-3 text-pretty text-muted-foreground">
        <div>
          <dt className="font-medium text-foreground">Pick del día</dt>
          <dd>Es el pick con más probabilidad según el modelo, no el de más value: el día parte por lo más seguro.</dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Value</dt>
          <dd>
            Modelo × cuota − 1: lo que ganarías en promedio por cada peso. Sobre 0, la cuota paga más de lo que el modelo cree justo; bajo 0, el mercado lo
            ve mejor.{fair && " Este pick no tiene cuota de casa de apuestas: la cuota es una estimación del propio modelo, así que su value no dice nada."}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Kelly</dt>
          <dd>Calcula el stake según esa ventaja. Se apuesta un cuarto de lo que pide, con un tope por apuesta, para aguantar las malas rachas.</dd>
        </div>
      </dl>
    </details>
  );
}

export function PickRow({ pick, registered }: { pick: SafePick; registered: boolean }) {
  return (
    <li className="grid gap-4 rounded-2xl border bg-card p-5 md:grid-cols-[1fr_16rem_auto] md:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <span>{pick.leagueName}</span>
          <span className="font-mono tabular-nums">{time(pick.kickoff)}</span>
        </p>
        <h3 className="mt-1 text-lg font-semibold text-pretty">{pick.matchLabel}</h3>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
          <span>{pick.marketLabel}</span>
          <span className="font-mono tabular-nums">
            <span className="sr-only">cuota </span>
            {oddsFmt.format(pick.odds)}
          </span>
        </p>
      </div>
      <ProbabilityBar compact model={pick.modelProbability} odds={pick.odds} />
      <div className="flex flex-wrap items-center gap-3 md:justify-end">
        <ValueBadge pick={pick} />
        <Action pick={pick} registered={registered} />
      </div>
    </li>
  );
}

export function MatchTicker({ matches }: { matches: DayMatch[] }) {
  return (
    <section aria-labelledby="partidos" className="mt-12 border-t pt-8">
      <h2 id="partidos" className="font-display text-display-sm uppercase">
        Partidos del día
      </h2>
      {/* Screen readers get the list once; the scrolling copies are decoration. */}
      <ul className="sr-only">
        {matches.map((m) => (
          <li key={m.id}>
            {time(m.kickoff)} {m.home} contra {m.away}
            {m.odds ? `, cuota ${oddsFmt.format(m.odds)}` : ""}
          </li>
        ))}
      </ul>
      <TickerPause>
        <Marquee aria-hidden="true" pauseOnHover className="mt-4 [--duration:48s] [--gap:0.75rem]">
          {matches.map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
              <span className="font-mono text-muted-foreground tabular-nums">{time(m.kickoff)}</span>
              <span className="font-medium whitespace-nowrap">
                {m.home} <span className="text-muted-foreground">vs</span> {m.away}
              </span>
              {m.odds && <span className="font-mono tabular-nums">{oddsFmt.format(m.odds)}</span>}
            </div>
          ))}
        </Marquee>
      </TickerPause>
    </section>
  );
}

/** Same boxes as the hero and three rows, so nothing jumps when the picks arrive. */
export function PicksSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando picks">
      <SlowNotice />
      <div className="mt-8 grid gap-4 md:grid-cols-[1fr_20rem]">
        <div className="space-y-5 rounded-2xl border bg-card p-5 md:p-7">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-20 w-3/4 md:h-36" />
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-11 w-44" />
        </div>
        <Skeleton className="h-44 rounded-2xl" />
      </div>
      <Skeleton className="mt-12 h-10 w-56" />
      <ul className="mt-6 space-y-3">
        {[0, 1, 2].map((i) => (
          <li key={i} className="grid gap-4 rounded-2xl border bg-card p-5 md:grid-cols-[1fr_16rem_auto] md:items-center">
            <div className="space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <Skeleton className="h-8" />
            <Skeleton className="h-11 w-40" />
          </li>
        ))}
      </ul>
    </div>
  );
}
