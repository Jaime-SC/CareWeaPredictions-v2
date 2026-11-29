import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dataSource, type HealthData } from "@/app/_server/source";
import { CompareBars } from "@/components/analytics/compare-bars";
import { MIN_SAMPLE, RELIABLE_SAMPLE } from "@/components/analytics/metrics";
import { AnalyticsSkeleton, parseSort, SampleState, SectionHead, type Sort, SortHeader, sortParam, sortRows } from "@/components/analytics/ui";
import { EmptyState } from "@/components/empty-screen";
import { ErrorState } from "@/components/error-state";
import { clp, pct, pp, signedPct } from "@/components/format";
import AppleActivityCard from "@/components/kokonutui/apple-activity-card";
import { StatusBadge, type StatusKind } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import type { BiasBucket } from "@/lib/algorithm-health";
import { type MetricStatus, READINESS_THRESHOLDS as T, type ReadinessMetric } from "@/lib/pro-metrics";

export const metadata: Metadata = { title: "Salud del modelo" };

const SORT_KEYS = ["mercado", "muestra", "predicha", "real", "desvio"] as const;
type SortKey = (typeof SORT_KEYS)[number];
const DEFAULT_SORT: Sort<SortKey> = { key: "muestra", dir: "desc" };
const SORT_VALUE: Record<SortKey, (b: BiasBucket) => number | string> = {
  mercado: (b) => b.label,
  muestra: (b) => b.won + b.lost,
  predicha: (b) => b.avgModelProb,
  real: (b) => b.winRate,
  desvio: (b) => b.calibrationGap,
};
const sortHref = (s: Sort<SortKey>) => (s.key === DEFAULT_SORT.key && s.dir === DEFAULT_SORT.dir ? "/salud" : `/salud?orden=${sortParam(s)}`);

const num2 = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num3 = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

const STATUS: Record<MetricStatus, { kind: StatusKind; label: string }> = {
  pass: { kind: "won", label: "Pasa" },
  fail: { kind: "risk", label: "No pasa" },
  thin: { kind: "pending", label: "Sin muestra suficiente" },
};

/** Our own one-liners: what the number means and from when it can be trusted. The values come from lib/pro-metrics. */
const READINESS: Record<ReadinessMetric["id"], { label: string; goal: string; means: string; show: (m: ReadinessMetric) => string }> = {
  sample: { label: "Muestra", goal: `≥ ${T.minSample}`, means: `Apuestas liquidadas. Bajo ${T.minSample}, una racha pesa más que el modelo.`, show: (m) => String(m.value ?? 0) },
  roi: { label: "Yield", goal: `≥ +${T.minRoiPct} %`, means: `Ganancia ÷ apostado. Se juzga desde ${T.minSample} liquidadas.`, show: (m) => (m.value == null ? "—" : signedPct.format(m.value / 100)) },
  clv: {
    label: "CLV",
    goal: `> ${pct.format(T.minClvRate)}`,
    means: `Parte de tus cuotas que fue mejor que la de cierre: la señal más temprana de ventaja. Se juzga desde ${T.minClvSample} comparaciones.`,
    show: (m) => (m.value == null ? "—" : pct.format(m.value)),
  },
  profitFactor: {
    label: "Factor de beneficio",
    goal: `> ${num2.format(T.minProfitFactor)}`,
    means: "Ganancias brutas ÷ pérdidas brutas. Con pocas apuestas, una sola ganada lo dispara.",
    show: (m) => (m.value == null ? "—" : m.value >= 999 ? "∞" : num2.format(m.value)),
  },
  pValue: {
    label: "p-valor",
    goal: `< ${num2.format(T.maxPValue)}`,
    means: "Probabilidad de que el resultado sea solo suerte. Se calcula desde 30 liquidadas.",
    show: (m) => (m.value == null ? "—" : m.value < 0.001 ? "< 0,001" : num3.format(m.value)),
  },
  maxDrawdown: {
    label: "Drawdown máximo",
    goal: `< ${T.maxDrawdownPct} %`,
    means: "La peor caída desde un máximo, como parte del bankroll. Mide si el stake está bien medido.",
    show: (m) => (m.value == null ? "—" : pct.format(m.value / 100)),
  },
};

const HEALTH: Record<BiasBucket["health"], string> = {
  healthy: "Calibrado",
  overconfident: "Optimista",
  underconfident: "Conservador",
  thin: "Muestra corta",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sort = parseSort((await searchParams).orden, SORT_KEYS, DEFAULT_SORT);
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="font-display text-display uppercase">Salud del modelo</h1>
      <p className="mt-3 max-w-[36rem] text-pretty text-muted-foreground">El modelo se audita con lo ya liquidado: si sus probabilidades se cumplen, si toma mejores cuotas que el cierre y cuánto cae el bankroll en una mala racha.</p>
      <Suspense fallback={<AnalyticsSkeleton label="Cargando salud del modelo" tiles={3} />}>
        <Health sort={sort} />
      </Suspense>
    </main>
  );
}

async function Health({ sort }: { sort: Sort<SortKey> }) {
  await connection(); // live data: never prerender it at build time
  let data: HealthData;
  try {
    data = await (await dataSource()).health();
  } catch (error) {
    console.error("[salud]", error);
    return <ErrorState className="mt-6" title="No se pudo calcular la salud del modelo" note="La base de datos no respondió. Nada se modificó." />;
  }
  const { health, readiness: r } = data;

  if (r.settledTickets === 0 && health.evaluatedLegs === 0) {
    return (
      <EmptyState className="mt-6" empty="Sin apuestas liquidadas" note="La calibración, el CLV y el drawdown se calculan cuando los crons liquidan tus primeras apuestas.">
        <Link href="/historial" className={buttonVariants({ variant: "outline", className: "mt-5 h-11 px-5" })}>
          Ver historial
        </Link>
      </EmptyState>
    );
  }

  // One vocabulary for every verdict: below the sample a metric needs, it is "Sin muestra suficiente", never
  // "No pasa". The backend only marks n = 0 as thin; the sample-bound ones wait for its 300 here.
  const SAMPLE_BOUND = new Set<ReadinessMetric["id"]>(["sample", "roi", "profitFactor", "pValue"]);
  const statusOf = (m: ReadinessMetric): MetricStatus => (SAMPLE_BOUND.has(m.id) && r.settledTickets < T.minSample ? "thin" : m.status);
  const passed = r.metrics.filter((m) => statusOf(m) === "pass").length;
  const metric = (id: ReadinessMetric["id"]) => r.metrics.find((m) => m.id === id)!;
  const clv = metric("clv");
  const yieldM = metric("roi");
  const calibrated = health.byMarket.filter((b) => b.won + b.lost > 0);

  return (
    <>
      {r.settledTickets < MIN_SAMPLE && (
        <SampleState
          className="mt-6"
          title="Muestra insuficiente"
          have={r.settledTickets}
          need={MIN_SAMPLE}
          unit="liquidadas"
          note="Con tan pocas apuestas, ninguna de estas métricas distingue un modelo bueno de una racha. Se muestran, pero todavía no dicen nada."
        />
      )}

      {/* The answer to "can I raise the stake?" goes first; the evidence follows. */}
      <p className="mt-6 text-lg font-medium text-pretty">
        <span className="font-mono tabular-nums">{passed}</span> de <span className="font-mono tabular-nums">{r.metrics.length}</span> criterios pasan.{" "}
        <span className="text-muted-foreground">{passed === r.metrics.length ? "La estrategia está probada." : "Mantén el stake conservador."}</span>
      </p>

      <section aria-labelledby="readiness" className="mt-4 rounded-2xl border bg-card p-5 md:p-7">
        <SectionHead
          id="readiness"
          title="¿Ya se puede juzgar?"
          note="Cada anillo cuenta la muestra liquidada contra la que necesita esa métrica para ser confiable. Un anillo lleno no significa que el modelo gane: significa que el valor de al lado ya dice algo."
        />
        {/* The card is a size container: an auto column would give it zero width. */}
        <div className="mt-4 grid items-center gap-6 md:grid-cols-[22rem_1fr]">
          <AppleActivityCard
            className="p-0"
            title="Muestra liquidada"
            titleAs="h3"
            activities={[
              { label: "CLV", color: "var(--value)", colorEnd: "var(--value)", size: 200, current: r.clvCompared, target: T.minClvSample, unit: "cierres" },
              { label: "Yield", color: "var(--won)", colorEnd: "var(--won)", size: 152, current: r.settledTickets, target: RELIABLE_SAMPLE, unit: "apuestas" },
              { label: "Calibración", color: "var(--pending)", colorEnd: "var(--pending)", size: 104, current: health.evaluatedLegs, target: RELIABLE_SAMPLE, unit: "selecciones" },
            ]}
          />
          <dl className="grid gap-5 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
            <Value label="CLV" value={READINESS.clv.show(clv)} status={statusOf(clv)} means={`Le ganó al cierre en ${r.clvBeats} de ${r.clvCompared} comparaciones. Meta ${READINESS.clv.goal}.`} />
            <Value label="Yield" value={READINESS.roi.show(yieldM)} status={statusOf(yieldM)} means={`Sobre ${r.settledTickets} apuestas liquidadas. Meta ${READINESS.roi.goal} desde ${T.minSample}.`} />
            <Value
              label="Calibración"
              value={health.evaluatedLegs ? pp(health.overallCalibrationGap) : "—"}
              status={health.evaluatedLegs >= RELIABLE_SAMPLE ? (Math.abs(health.overallCalibrationGap) < 0.08 ? "pass" : "fail") : "thin"}
              means={`Predijo ${pct.format(health.overallAvgModelProb)} y acertó ${pct.format(health.overallWinRate)}. Positivo = optimista; ±8 pp es el límite.`}
            />
          </dl>
        </div>
      </section>

      {calibrated.length > 0 && (
        <section aria-labelledby="calibracion" className="mt-12 border-t pt-8">
          <SectionHead
            id="calibracion"
            title="Calibración por mercado"
            note="Probabilidad media que dio el modelo contra lo que pasó. Si el modelo dice 80 % y acierta 70 %, es optimista. Con menos de 8 selecciones un mercado no se juzga."
          />
          <figure className="mt-6 rounded-2xl border bg-card p-4">
            <figcaption className="mb-2 text-sm font-medium">Probabilidad predicha vs. acierto real (%), mercados con 8 o más selecciones</figcaption>
            <CompareBars data={calibrated.filter((b) => b.health !== "thin").map((b) => ({ label: b.label, a: b.winRate * 100, b: b.avgModelProb * 100 }))} a="Real" b="Predicha" />
          </figure>
          <div className="mt-4 overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">Calibración por mercado: muestra, probabilidad predicha, acierto real, desvío y diagnóstico</caption>
              <thead className="bg-muted text-left text-xs text-muted-foreground">
                <tr>
                  <SortHeader sort={sort} href={sortHref} col="mercado" label="Mercado" align="left" className="px-4" />
                  {/* Phones keep Real and the verdict as columns; sample and prediction move under the name. */}
                  <SortHeader sort={sort} href={sortHref} col="muestra" label="Muestra" className="hidden sm:table-cell" />
                  <SortHeader sort={sort} href={sortHref} col="predicha" label="Predicha" className="hidden sm:table-cell" />
                  <SortHeader sort={sort} href={sortHref} col="real" label="Real" />
                  <SortHeader sort={sort} href={sortHref} col="desvio" label="Desvío" className="hidden sm:table-cell" />
                  <th scope="col" className="px-4 py-2.5 font-medium">Diagnóstico</th>
                </tr>
              </thead>
              <tbody>
                {sortRows(calibrated, sort, SORT_VALUE).map((b) => (
                  <tr key={b.key} className="border-t">
                    <th scope="row" className="px-4 py-3 text-left font-medium">
                      {b.label}
                      <span className="mt-1 block font-mono text-xs font-normal text-muted-foreground tabular-nums sm:hidden">
                        n = {b.won + b.lost} · predijo {pct.format(b.avgModelProb)}
                      </span>
                    </th>
                    <td className="hidden px-3 py-3 text-right font-mono tabular-nums sm:table-cell">{b.won + b.lost}</td>
                    <td className="hidden px-3 py-3 text-right font-mono tabular-nums sm:table-cell">{pct.format(b.avgModelProb)}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{pct.format(b.winRate)}</td>
                    <td className="hidden px-3 py-3 text-right font-mono tabular-nums sm:table-cell">{pp(b.calibrationGap)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge kind={b.health === "healthy" ? "won" : b.health === "thin" ? "pending" : "risk"}>{HEALTH[b.health]}</StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="checklist" className="mt-12 border-t pt-8">
        <SectionHead
          id="checklist"
          title="Antes de subir el stake"
          note={`La estrategia se da por probada solo cuando pasan los ${r.metrics.length}. Muestra, yield, factor de beneficio y p-valor se juzgan desde ${T.minSample} liquidadas.`}
        />
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {r.metrics.map((m) => {
            const info = READINESS[m.id];
            return (
              <li key={m.id} className="rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{info.label}</h3>
                  <StatusBadge kind={STATUS[statusOf(m)].kind}>{STATUS[statusOf(m)].label}</StatusBadge>
                </div>
                <p className="mt-2 flex items-baseline gap-3">
                  <span className="font-mono text-2xl tabular-nums">{info.show(m)}</span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">meta {info.goal}</span>
                </p>
                {m.id === "maxDrawdown" && r.maxDrawdownAmount > 0 && (
                  <p className="mt-1 font-mono text-sm text-pretty text-muted-foreground tabular-nums">
                    {clp.format(r.maxDrawdownAmount)} de un bankroll de {clp.format(r.initialBankroll)} (el actual)
                  </p>
                )}
                <p className="mt-2 text-sm text-pretty text-muted-foreground">{info.means}</p>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function Value({ label, value, status, means }: { label: string; value: string; status: MetricStatus; means: string }) {
  return (
    <div>
      <dt className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {label}
        <StatusBadge kind={STATUS[status].kind}>{STATUS[status].label}</StatusBadge>
      </dt>
      <dd className="mt-1 font-mono text-2xl tabular-nums">{value}</dd>
      <dd className="mt-1 text-xs text-pretty text-muted-foreground">{means}</dd>
    </div>
  );
}
