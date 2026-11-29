import Link from "next/link";
import { Suspense } from "react";
import { hasWriteAccess } from "@/app/_server/access";
import { betKey, dataSource, type PicksDay } from "@/app/_server/source";
import { ALLOWED_LEAGUES, LEAGUE_IDS_BY_COUNTRY, PREDICTION_FILTER_COUNTRIES } from "@/config/allowed-leagues";
import { EmptyState } from "@/components/empty-screen";
import { ErrorState } from "@/components/error-state";
import { civilDay } from "@/components/format";
import { type Filters, type LeagueGroup, PickFilters } from "@/components/picks/filters";
import { MatchTicker, PickHero, PickRow, PicksSkeleton } from "@/components/picks/pick-cards";
import { RegisterProvider } from "@/components/picks/register";
import { buttonVariants } from "@/components/ui/button";
import { chileDateOffset } from "@/lib/utils";

const GROUPS: LeagueGroup[] = PREDICTION_FILTER_COUNTRIES.map((country) => ({
  country,
  leagues: LEAGUE_IDS_BY_COUNTRY[country].flatMap((id) => ALLOWED_LEAGUES.filter((l) => l.id === id)),
})).filter((g) => g.leagues.length > 0);

/** Today and the next three days, Chile time. */
function dateOptions() {
  return [0, 1, 2, 3].map((i) => {
    const value = chileDateOffset(i);
    return { value, label: i === 0 ? "Hoy" : i === 1 ? "Mañana" : civilDay(value) };
  });
}

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Only values the UI offers get through: an edited URL falls back to "today, everything". */
function readFilters(sp: Awaited<Search>, dates: { value: string }[]): Filters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const fecha = dates.some((d) => d.value === one("fecha")) ? one("fecha")! : dates[0].value;
  const pais = GROUPS.some((g) => g.country === one("pais")) ? one("pais") : undefined;
  const pool = pais ? GROUPS.filter((g) => g.country === pais) : GROUPS;
  const liga = pool.some((g) => g.leagues.some((l) => String(l.id) === one("liga"))) ? one("liga") : undefined;
  return { fecha, pais, liga };
}

export default async function Home({ searchParams }: { searchParams: Search }) {
  const dates = dateOptions();
  const filters = readFilters(await searchParams, dates);
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">Picks seguros</h1>
      <PickFilters dates={dates} groups={GROUPS} current={filters} />
      {/* The key remounts the boundary on every filter change, so the skeleton shows instead of stale picks. */}
      <Suspense key={`${filters.fecha}|${filters.pais}|${filters.liga}`} fallback={<PicksSkeleton />}>
        <Picks filters={filters} />
      </Suspense>
    </main>
  );
}

async function Picks({ filters }: { filters: Filters }) {
  const src = await dataSource();
  let day: PicksDay;
  try {
    day = await src.picks({ date: filters.fecha, countries: filters.pais, leagueIds: filters.liga });
  } catch (error) {
    console.error("[home] picks", error);
    return <ErrorState className="mt-8" title="No se pudieron cargar los picks" note="El motor de predicción no respondió. No se registró nada." />;
  }

  if (day.picks.length === 0) {
    const filtered = !!(filters.pais || filters.liga);
    const dates = dateOptions();
    const next = dates[dates.findIndex((d) => d.value === filters.fecha) + 1];
    return (
      <EmptyState
        className="mt-8"
        empty="Sin picks seguros"
        note={filtered ? "Ningún partido con estos filtros tiene un pick seguro con ventaja sobre la cuota." : "Ningún partido de este día tiene un pick seguro con ventaja sobre la cuota. El bankroll se queda quieto."}
      >
        {filtered ? (
          <Link href={filters.fecha === dates[0].value ? "/" : `/?fecha=${filters.fecha}`} className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
            Quitar filtros
          </Link>
        ) : (
          next && (
            <Link href={`/?fecha=${next.value}`} className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
              {next.label === "Mañana" ? "Ver mañana" : `Ver ${next.label}`}
            </Link>
          )
        )}
      </EmptyState>
    );
  }

  // Already registered today: a failed read only means the badge is missing; the server still refuses a duplicate.
  const registered = new Set(
    (await src.registeredOn(filters.fecha).catch(() => [])).flatMap((t) => t.legs.map((l) => betKey(l.matchId, l.matchLabel, l.market))),
  );
  const isRegistered = (p: PicksDay["picks"][number]) => registered.has(betKey(p.matchId, p.matchLabel, p.market));
  const [top, ...rest] = day.picks;

  return (
    <RegisterProvider date={filters.fecha} unlocked={await hasWriteAccess()} pickCount={day.picks.length}>
      <PickHero pick={top} registered={isRegistered(top)} />
      {rest.length > 0 && (
        <section aria-labelledby="mas-picks" className="mt-12 border-t pt-8">
          <h2 id="mas-picks" className="font-display text-display-sm uppercase">
            Más picks <span className="font-mono text-2xl text-muted-foreground tabular-nums">{rest.length}</span>
          </h2>
          <ul className="mt-6 space-y-3">
            {rest.map((p) => (
              <PickRow key={`${p.matchId}:${p.market}`} pick={p} registered={isRegistered(p)} />
            ))}
          </ul>
        </section>
      )}
      {day.matches.length > 0 && <MatchTicker matches={day.matches} />}
    </RegisterProvider>
  );
}
