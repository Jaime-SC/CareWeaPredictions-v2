import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dataSource, type StatsData } from "@/app/_server/source";
import { CompareBars } from "@/components/analytics/compare-bars";
import { MetricTile } from "@/components/analytics/metric-tile";
import { byMarket, inPeriod, MIN_SAMPLE, type MarketRow, type Period, PERIODS, pnlPoints, RELIABLE_SAMPLE, summarize } from "@/components/analytics/metrics";
import { AnalyticsSkeleton, parseSort, SampleState, SectionHead, SegmentedLinks, type Sort, SortHeader, sortParam, sortRows } from "@/components/analytics/ui";
import { EmptyState } from "@/components/empty-screen";
import { ErrorState } from "@/components/error-state";
import { CLP, civilDay, clp, pct, pp, signedClp, signedPct } from "@/components/format";
import { PnlChart } from "@/components/history/pnl-chart";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { chileDateOffset } from "@/lib/utils";

export const metadata: Metadata = { title: "Stats" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const PCT = { style: "percent", maximumFractionDigits: 1 } as const;
const SIGNED_PCT = { ...PCT, signDisplay: "exceptZero" } as const;
const SORT_KEYS = ["mercado", "muestra", "acierto", "implicita", "ventaja", "yield"] as const;
type SortKey = (typeof SORT_KEYS)[number];
const DEFAULT_SORT: Sort<SortKey> = { key: "muestra", dir: "desc" };
const SORT_VALUE: Record<SortKey, (r: MarketRow) => number | string | null> = {
  mercado: (r) => r.label,
  muestra: (r) => r.n,
  acierto: (r) => r.hitRate,
  implicita: (r) => r.implied,
  ventaja: (r) => r.hitRate - r.implied,
  yield: (r) => r.yield,
};
/** Period and table order both live in the URL; each keeps the other. */
const href = (p: Period, sort: Sort<SortKey> = DEFAULT_SORT) => {
  const q = new URLSearchParams();
  if (p.value !== "todo") q.set("periodo", p.value);
  if (sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) q.set("orden", sortParam(sort));
  return q.size ? `/stats?${q}` : "/stats";
};
const fmtYield = (v: number | null) => (v === null ? "—" : signedPct.format(v));

export default async function Page({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const raw = params.periodo;
  const sort = parseSort(params.orden, SORT_KEYS, DEFAULT_SORT);
  // Only offered values get through: an edited URL falls back to "Todo".
  const period = PERIODS.find((p) => p.value === raw) ?? PERIODS[3];
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">Stats</h1>
      <SegmentedLinks className="mt-6 md:w-fit" label="Periodo" current={period.value} options={PERIODS.map((p) => ({ value: p.value, label: p.label, href: href(p, sort) }))} />
      <Suspense key={period.value} fallback={<AnalyticsSkeleton label="Cargando estadísticas" />}>
        <Stats period={period} sort={sort} />
      </Suspense>
    </main>
  );
}

async function Stats({ period, sort }: { period: Period; sort: Sort<SortKey> }) {
  await connection(); // live data: never prerender it at build time
  let data: StatsData;
  try {
    data = await (await dataSource()).stats();
  } catch (error) {
    console.error("[stats]", error);
    return <ErrorState className="mt-6" title="No se pudieron cargar las estadísticas" note="La base de datos no respondió. Tus apuestas siguen guardadas." />;
  }

  const tickets = inPeriod(data.tickets, period, chileDateOffset(0));
  if (tickets.length === 0) {
    return (
      <EmptyState className="mt-6" empty={period.days ? `Sin apuestas en ${period.label}` : "Sin apuestas registradas"} note="Las estadísticas salen de las apuestas liquidadas. Las pendientes no cuentan.">
        <Link href={period.days ? "/stats" : "/"} className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
          {period.days ? "Ver todo el historial" : "Ver picks del día"}
        </Link>
      </EmptyState>
    );
  }

  const s = summarize(tickets);
  const roi = data.bankroll > 0 && s.settled > 0 ? s.net / data.bankroll : null;
  const n = `n = ${s.settled} liquidadas`;
  const thin = s.settled < MIN_SAMPLE;
  const points = pnlPoints(tickets);
  const markets = byMarket(tickets);

  return (
    <>
      {s.settled < MIN_SAMPLE && (
        <SampleState
          className="mt-6"
          title="Muestra insuficiente"
          have={s.settled}
          need={MIN_SAMPLE}
          unit="liquidadas"
          note={`Los números se miran desde ${MIN_SAMPLE} liquidadas y se juzgan desde ${RELIABLE_SAMPLE}. Con menos de ${MIN_SAMPLE}, el yield y el acierto son mayormente suerte: van atenuados.`}
        />
      )}

      {/* Below the minimum the figures go muted: the banner says "don't judge yet", the numbers must not shout. */}
      <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricTile
          label="Ganancia neta"
          value={Math.abs(s.net)}
          prefix={s.net > 0 ? "+" : s.net < 0 ? "−" : undefined}
          text={signedClp(s.net)}
          format={CLP}
          tone={thin ? "muted" : s.net > 0 ? "won" : s.net < 0 ? "lost" : undefined}
          sample={n}
          note={`Sobre ${clp.format(s.staked)} apostados.`}
        />
        <MetricTile label="Yield" value={s.yield} text={fmtYield(s.yield)} format={SIGNED_PCT} sample={n} tone={thin ? "muted" : undefined} note={`Ganancia ÷ apostado. Se juzga desde ${RELIABLE_SAMPLE}.`} />
        <MetricTile label="ROI sobre bankroll" value={roi} text={fmtYield(roi)} format={SIGNED_PCT} sample={n} tone={thin ? "muted" : undefined} note={`Ganancia ÷ bankroll actual (${clp.format(data.bankroll)}).`} />
        <MetricTile
          label="Acierto"
          value={s.hitRate}
          text={s.hitRate === null ? "—" : pct.format(s.hitRate)}
          format={PCT}
          tone={thin ? "muted" : undefined}
          sample={`${s.won} de ${s.settled} ganadas`}
          note="Ganadas ÷ liquidadas. Las nulas no cuentan."
        />
      </dl>

      <figure className="mt-4 rounded-2xl border bg-card p-4">
        <figcaption className="text-sm font-medium">Evolución: ganancia acumulada (CLP)</figcaption>
        {points.length >= 2 ? (
          <>
            <p className="sr-only">
              {points.length} días liquidados, del {civilDay(points[0].date)} al {civilDay(points.at(-1)!.date)}. Termina en {signedClp(points.at(-1)!.pnl)}; el punto más bajo fue{" "}
              {signedClp(Math.min(...points.map((p) => p.pnl)))} y el más alto {signedClp(Math.max(...points.map((p) => p.pnl)))}.
            </p>
            <div aria-hidden="true">
              <PnlChart points={points} />
            </div>
          </>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">La curva aparece con dos días liquidados.</p>
        )}
      </figure>

      <Markets rows={markets} sort={sort} href={(s) => href(period, s)} />
    </>
  );
}

/** Per market family: the base F5 uses to decide which markets to keep, validate or punish. */
function Markets({ rows, sort, href }: { rows: MarketRow[]; sort: Sort<SortKey>; href: (s: Sort<SortKey>) => string }) {
  if (rows.length === 0) return null;
  const sorted = sortRows(rows, sort, SORT_VALUE);
  const th = { sort, href };
  return (
    <section aria-labelledby="mercados" className="mt-12 border-t pt-8">
      <SectionHead
        id="mercados"
        title="Por mercado"
        note={`Acierto real contra la probabilidad que implicaba la cuota; la ventaja es la diferencia. Un mercado se mira desde ${MIN_SAMPLE} selecciones liquidadas.`}
      />
      <figure className="mt-6 rounded-2xl border bg-card p-4">
        <figcaption className="mb-2 text-sm font-medium">Acierto vs. probabilidad implícita (%)</figcaption>
        <CompareBars data={rows.map((r) => ({ label: r.label, a: r.hitRate * 100, b: r.implied * 100 }))} a="Acierto" b="Implícita" />
      </figure>
      <div className="mt-4 overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Rendimiento por mercado: muestra, acierto, probabilidad implícita, ventaja, yield y si la muestra alcanza</caption>
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <SortHeader {...th} col="mercado" label="Mercado" align="left" className="px-4" />
              {/* Phones keep Ventaja and Yield as columns; sample and hit rate move under the market name. */}
              <SortHeader {...th} col="muestra" label="Muestra" className="hidden sm:table-cell" />
              <SortHeader {...th} col="acierto" label="Acierto" className="hidden sm:table-cell" />
              <SortHeader {...th} col="implicita" label="Implícita" className="hidden sm:table-cell" />
              <SortHeader {...th} col="ventaja" label="Ventaja" />
              <SortHeader {...th} col="yield" label="Yield" />
              <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">Muestra suficiente</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const enough = r.n >= MIN_SAMPLE;
              return (
                <tr key={r.key} className="border-t">
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {r.label}
                    {r.heuristic && " "}
                    {r.heuristic && <span className="ml-1 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">Heurístico</span>}
                    <span className="mt-1 block font-mono text-xs font-normal text-muted-foreground tabular-nums sm:hidden">
                      n = {r.n} · acierto {pct.format(r.hitRate)}
                    </span>
                    <span className="mt-1 block text-xs font-normal text-muted-foreground md:hidden">{enough ? "Muestra suficiente" : `Muestra insuficiente: faltan ${MIN_SAMPLE - r.n}`}</span>
                  </th>
                  <td className="hidden px-3 py-3 text-right font-mono tabular-nums sm:table-cell">{r.n}</td>
                  <td className="hidden px-3 py-3 text-right font-mono tabular-nums sm:table-cell">{pct.format(r.hitRate)}</td>
                  <td className="hidden px-3 py-3 text-right font-mono text-muted-foreground tabular-nums sm:table-cell">{pct.format(r.implied)}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">{pp(r.hitRate - r.implied)}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">{fmtYield(r.yield)}</td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    {enough ? <StatusBadge kind="won">Suficiente</StatusBadge> : <StatusBadge kind="pending">{`Faltan ${MIN_SAMPLE - r.n}`}</StatusBadge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
