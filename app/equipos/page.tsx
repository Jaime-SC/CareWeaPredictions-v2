import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dataSource, type FormMatch } from "@/app/_server/source";
import { SampleState } from "@/components/analytics/ui";
import { EmptyState } from "@/components/empty-screen";
import { ErrorState } from "@/components/error-state";
import { civilDay, pct } from "@/components/format";
import { TeamSearch } from "@/components/teams/team-search";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { TeamProfileSnapshot } from "@/lib/team-profile-shared";
import { cn } from "@/lib/utils";
import { LEAGUE_IDS_BY_COUNTRY } from "@/config/allowed-leagues";

/** Leagues Inicio can filter by: only those get a "picks" link (any other ?liga= falls back to everything). */
const PICK_LEAGUES = new Set(Object.values(LEAGUE_IDS_BY_COUNTRY).flat());

export const metadata: Metadata = { title: "Equipos" };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Below this many analysed matches the averages swing on a single result. */
const MIN_MATCHES = 10;
const avg = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const teamHref = (q: string, id?: number) => {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (id) p.set("equipo", String(id));
  return p.size ? `/equipos?${p}` : "/equipos";
};

export default async function Page({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const equipo = Number(one(sp.equipo)) || undefined;
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">Equipos</h1>
      <TeamSearch q={q} />
      <Suspense key={`${q}|${equipo}`} fallback={<TeamsSkeleton selected={!!equipo} />}>
        <Teams q={q} equipo={equipo} />
      </Suspense>
    </main>
  );
}

async function Teams({ q, equipo }: { q: string; equipo?: number }) {
  await connection(); // live data: never prerender it at build time
  const src = await dataSource();
  let teams: TeamProfileSnapshot[];
  try {
    teams = await src.teams(q);
  } catch (error) {
    console.error("[equipos]", error);
    return <ErrorState className="mt-6" title="No se pudieron cargar los equipos" note="La base de datos no respondió." />;
  }

  // A shared link can point at a team the current search leaves out.
  const selected = equipo ? (teams.find((t) => t.teamId === equipo) ?? (await src.teams("").catch(() => [])).find((t) => t.teamId === equipo)) : undefined;

  if (teams.length === 0 && !selected) {
    return q ? (
      <EmptyState className="mt-6" empty="Ningún equipo coincide" note={`No hay perfiles con "${q}" en el nombre.`}>
        <Link href="/equipos" className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
          Limpiar búsqueda
        </Link>
      </EmptyState>
    ) : (
      <EmptyState className="mt-6" empty="Sin perfiles aún" note="Los perfiles se arman con los partidos liquidados. Aparecen cuando los crons procesan los primeros." />
    );
  }

  return (
    <div className="mt-6 grid gap-6 md:grid-cols-[18rem_1fr] md:items-start">
      {/* Phones: the list, then the team on its own screen. Desktop: both side by side. */}
      <nav aria-label="Resultados" className={cn(selected && "hidden md:block")}>
        <p className="mb-2 text-xs text-muted-foreground" aria-live="polite">
          {teams.length} {teams.length === 1 ? "equipo" : "equipos"}
        </p>
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card md:max-h-[calc(100dvh-16rem)] md:overflow-y-auto">
          {teams.map((t) => (
            <li key={t.teamId}>
              <Link
                href={teamHref(q, t.teamId)}
                scroll={false}
                aria-current={t.teamId === selected?.teamId ? "page" : undefined}
                className="group flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=page]:bg-accent aria-[current=page]:font-semibold"
              >
                <span className="min-w-0">
                  <span className="block truncate">{t.teamName}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground group-aria-[current=page]:text-foreground/85">{t.leagueName ?? "Otros"}</span>
                </span>
                <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground tabular-nums group-aria-[current=page]:text-foreground/85">
                  {t.totalMatchesAnalyzed} <abbr title="partidos jugados analizados">PJ</abbr>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {selected ? (
        <TeamDetail team={selected} backHref={teamHref(q)} />
      ) : (
        <p role={equipo ? "status" : undefined} className={cn("rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground", !equipo && "hidden md:block")}>
          {equipo ? "No se encontró ese equipo entre los perfiles. Elige otro de la lista." : "Elige un equipo para ver su forma y cómo rinde de local y de visita."}
        </p>
      )}
    </div>
  );
}

async function TeamDetail({ team: t, backHref }: { team: TeamProfileSnapshot; backHref: string }) {
  const form = await (await dataSource()).form(t.teamName).catch((error) => {
    console.error("[equipos] form", error);
    return null;
  });
  const rows: [string, string, string][] = [
    ["Partidos", String(t.homeMatchesCount), String(t.awayMatchesCount)],
    ["Goles a favor (prom.)", avg.format(t.avgGoalsScoredHome), avg.format(t.avgGoalsScoredAway)],
    ["Goles en contra (prom.)", avg.format(t.avgGoalsConcededHome), avg.format(t.avgGoalsConcededAway)],
    ["Partidos con más de 1,5 goles", pct.format(t.over15GoalsRateHome), pct.format(t.over15GoalsRateAway)],
    ["Valla invicta", pct.format(t.cleanSheetRateHome), pct.format(t.cleanSheetRateAway)],
  ];
  const extra: [string, string][] = [
    ["Más de 2,5 goles", pct.format(t.over25GoalsRate)],
    ...(t.avgCornersFor != null ? ([["Córners a favor / en contra", `${avg.format(t.avgCornersFor)} / ${avg.format(t.avgCornersAgainst ?? 0)}`]] as [string, string][]) : []),
    ...(t.avgCardsFor != null ? ([["Tarjetas a favor / en contra", `${avg.format(t.avgCardsFor)} / ${avg.format(t.avgCardsAgainst ?? 0)}`]] as [string, string][]) : []),
  ];
  return (
    <article aria-labelledby="equipo" className="min-w-0">
      <Link href={backHref} scroll={false} className={buttonVariants({ variant: "ghost", className: "-ml-2 mb-2 h-11 px-2 md:hidden" })}>
        <ArrowLeft aria-hidden="true" />
        Todos los equipos
      </Link>
      <div className="rounded-2xl border bg-card p-5 md:p-7">
        <p className="text-sm text-muted-foreground">
          {[t.leagueName, t.country].filter(Boolean).join(" · ")} · <span className="font-mono tabular-nums">{t.totalMatchesAnalyzed}</span> partidos analizados
        </p>
        <h2 id="equipo" className="mt-2 font-display text-display-sm text-balance uppercase md:text-display">
          {t.teamName}
        </h2>
        {t.primaryLeagueId != null && PICK_LEAGUES.has(t.primaryLeagueId) && (
          <Link href={`/?liga=${t.primaryLeagueId}`} className={buttonVariants({ variant: "outline", className: "mt-4 h-11 px-5" })}>
            Ver picks de {t.leagueName ?? "su liga"}
          </Link>
        )}

        {t.totalMatchesAnalyzed < MIN_MATCHES && (
          <SampleState
            inset
            className="mt-5"
            title="Muestra insuficiente"
            have={t.totalMatchesAnalyzed}
            need={MIN_MATCHES}
            unit="partidos"
            note="Con tan pocos partidos, un resultado mueve todos los promedios. El modelo lo pondera poco."
          />
        )}

        <section aria-labelledby="forma" className="mt-6">
          <h3 id="forma" className="text-sm font-medium">
            Forma reciente
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">Últimos partidos terminados que siguió el sistema, del más reciente al más antiguo.</p>
          <Form form={form} />
        </section>

        <section aria-labelledby="splits" className="mt-8">
          <h3 id="splits" className="text-sm font-medium">
            Local y visita
          </h3>
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Rendimiento de {t.teamName} de local y de visita</caption>
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">
                  <span className="sr-only">Métrica</span>
                </th>
                <th scope="col" className="py-2 text-right font-medium">Local</th>
                <th scope="col" className="py-2 pl-4 text-right font-medium">Visita</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([k, home, away]) => (
                <tr key={k} className="border-b last:border-0">
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal text-pretty">{k}</th>
                  <td className="py-2.5 text-right font-mono tabular-nums">{home}</td>
                  <td className="py-2.5 pl-4 text-right font-mono tabular-nums">{away}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-5 grid gap-3 sm:grid-cols-3">
            {extra.map(([k, v]) => (
              <div key={k} className="rounded-xl bg-muted px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </article>
  );
}

const RESULT = {
  W: { letter: "G", word: "Ganó", className: "bg-won/14 text-won" },
  D: { letter: "E", word: "Empató", className: "bg-void/14 text-void" },
  L: { letter: "P", word: "Perdió", className: "bg-lost/14 text-lost" },
} as const;

function Form({ form }: { form: FormMatch[] | null }) {
  if (form === null) return <p className="mt-3 text-sm text-muted-foreground">No se pudo leer la forma reciente.</p>;
  if (form.length === 0) return <p className="mt-3 text-sm text-pretty text-muted-foreground">El historial del sistema no tiene partidos terminados de este equipo.</p>;
  return (
    <ol className="mt-3 grid gap-2 sm:grid-cols-5">
      {form.map((m) => {
        const r = RESULT[m.goalsFor > m.goalsAgainst ? "W" : m.goalsFor < m.goalsAgainst ? "L" : "D"];
        return (
          <li key={m.id} className="flex items-center gap-3 rounded-xl border px-3 py-2 sm:flex-col sm:items-start sm:gap-1">
            {/* The letter carries the result as much as the hue does. */}
            <span aria-hidden="true" className={cn("grid size-7 place-items-center rounded-full font-mono text-sm font-semibold", r.className)}>
              {r.letter}
            </span>
            <span className="min-w-0 text-sm">
              <span className="sr-only">{r.word} </span>
              <span className="font-mono tabular-nums">
                {m.goalsFor}–{m.goalsAgainst}
              </span>{" "}
              <span className="text-muted-foreground">{m.home ? "vs" : "en"}</span> <span className="break-words">{m.opponent}</span>
              <span className="block text-xs text-muted-foreground">{civilDay(m.date.slice(0, 10))}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TeamsSkeleton({ selected }: { selected: boolean }) {
  return (
    <div aria-busy="true" aria-label="Cargando equipos" className="mt-6 grid gap-6 md:grid-cols-[18rem_1fr]">
      <div className={cn("space-y-2", selected && "hidden md:block")}>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
      <Skeleton className={cn("h-[28rem] rounded-2xl", !selected && "hidden md:block")} />
    </div>
  );
}
