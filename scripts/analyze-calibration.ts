/**
 * Read-only calibration report over settled Prediction rows (Neon).
 * Not in `npm run verify`: it reads Neon (same reason as run-backtest-compare).
 * Usage: npx tsx scripts/analyze-calibration.ts [--from=2026-09-07] [--splits=2026-09-21,2026-10-01]
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { SettledPick } from "../lib/probability-calibration";

function loadEnvFile(file: string): void {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env");
loadEnvFile(".env.local");

const arg = (name: string, fallback: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ??
  fallback;

const pct = (x: number) => `${(x * 100).toFixed(1)}`;

/** Comparison only: max-likelihood logit offset δ, Σ σ(logit p + δ) = wins. */
function fitOffset(picks: Array<{ p: number; won: boolean }>): number {
  const wins = Math.min(picks.length - 0.5, Math.max(0.5, picks.filter((k) => k.won).length));
  let lo = -6, hi = 6;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const s = picks.reduce((a, k) => a + 1 / (1 + Math.exp(-(Math.log(k.p / (1 - k.p)) + mid))), 0);
    if (s > wins) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Comparison only: 2-parameter logistic fit on logit(p) (Newton–Raphson). */
function fitPlatt(picks: Array<{ p: number; won: boolean }>): { a: number; b: number } {
  const lg = (p: number) => Math.log(Math.min(1 - 1e-6, Math.max(1e-6, p)) / (1 - Math.min(1 - 1e-6, Math.max(1e-6, p))));
  let a = 0, b = 1;
  for (let it = 0; it < 50; it++) {
    let ga = 0, gb = 0, haa = 0, hab = 0, hbb = 0;
    for (const k of picks) {
      const x = lg(k.p);
      const q = 1 / (1 + Math.exp(-(a + b * x)));
      const r = q - (k.won ? 1 : 0);
      const w = q * (1 - q);
      ga += r; gb += r * x; haa += w; hab += w * x; hbb += w * x * x;
    }
    const det = haa * hbb - hab * hab;
    if (Math.abs(det) < 1e-12) break;
    a -= (hbb * ga - hab * gb) / det;
    b -= (haa * gb - hab * ga) / det;
  }
  return { a, b };
}

async function main(): Promise<void> {
  const { prisma } = await import("../lib/db");
  const m = await import("../lib/probability-calibration");
  const pm = await import("../lib/pro-metrics");

  const rows = await prisma.prediction.findMany({
    where: { outcome: { in: ["WON", "LOST"] } },
    select: {
      market: true,
      odds: true,
      modelProbability: true,
      closingOdds: true,
      closingOddsAt: true,
      outcome: true,
      createdAt: true,
      fixture: { select: { matchDate: true } },
    },
  });

  // --from: keep only the regime of the current code (MODEL_PROB_CEILING 0.92 since the week of 2026-09-07)
  const from = Date.parse(`${arg("from", "2026-01-01")}T00:00:00Z`);
  const picks: SettledPick[] = rows.filter((r) => r.fixture.matchDate.getTime() >= from).map((r) => ({
    market: r.market,
    p: r.modelProbability,
    odds: r.odds,
    won: r.outcome === "WON",
    kickoffMs: r.fixture.matchDate.getTime(),
  }));

  console.log(`\n# Calibración — ${picks.length} selecciones liquidadas\n`);

  const table = (title: string, groups: Map<string, SettledPick[]>) => {
    console.log(`\n## ${title}\n`);
    console.log("| Grupo | n | p modelo | implícita | acierto (IC 95 %) | sesgo pp | Brier | log-loss |");
    console.log("|---|---|---|---|---|---|---|---|");
    for (const [key, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      const s = m.summarize(list);
      const [lo, hi] = m.wilsonInterval(s.wins, s.n);
      console.log(
        `| ${key} | ${s.n} | ${pct(s.meanP)} | ${pct(s.meanImplied)} | ${pct(s.hitRate)} (${pct(lo)}–${pct(hi)}) | ${(s.biasPp).toFixed(1)} | ${s.brier.toFixed(4)} | ${s.logLoss.toFixed(4)} |`
      );
    }
  };

  const by = (f: (p: SettledPick) => string) => {
    const g = new Map<string, SettledPick[]>();
    for (const p of picks) {
      const k = f(p);
      g.set(k, [...(g.get(k) ?? []), p]);
    }
    return g;
  };

  table("Total por origen de la cuota", by((p) => (m.isFairOddsPick(p) ? "POISSON_FAIR_ODDS" : "cuota real")));
  table("Por grupo de mercado (cuota real)", by((p) => (m.isFairOddsPick(p) ? "_fair" : m.marketFamily(p.market).label)));
  table("Por mercado (todas)", by((p) => p.market));
  table("Reliability por tramo de p (todas)", by((p) => m.probabilityBin(p.p)));

  // CLV diagnosis: when was the "closing" line captured, and how often did it not move?
  const clv = rows.filter(
    (r) => r.closingOdds != null && r.closingOddsAt != null && r.fixture.matchDate.getTime() >= from
  );
  const lagMin = (r: (typeof clv)[number]) =>
    (r.closingOddsAt!.getTime() - r.createdAt.getTime()) / 60_000;
  const beforeKoMin = (r: (typeof clv)[number]) =>
    (r.fixture.matchDate.getTime() - r.closingOddsAt!.getTime()) / 60_000;
  const inWindow = clv.filter((r) => beforeKoMin(r) <= 180 && beforeKoMin(r) >= -30);
  const same = clv.filter((r) => Math.abs(r.odds - r.closingOdds!) < 0.01);
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
  console.log(`\n## CLV\n`);
  console.log(`- Con closingOdds: ${clv.length} de ${rows.length}`);
  console.log(`- Cierre capturado en la ventana [−3 h, +30 min] del kickoff: ${inWindow.length}`);
  console.log(`- Mediana minutos pick → captura: ${median(clv.map(lagMin)).toFixed(0)}`);
  console.log(`- Mediana minutos captura → kickoff: ${median(clv.map(beforeKoMin)).toFixed(0)}`);
  console.log(`- Cuota tomada = cierre (±0,01): ${same.length} (${pct(same.length / Math.max(1, clv.length))} %)`);
  console.log(`- Batieron el cierre: ${clv.filter((r) => r.odds > r.closingOdds! + 0.01).length}; peor que el cierre: ${clv.filter((r) => r.odds < r.closingOdds! - 0.01).length}`);
  // F9 go/stop metric: same sample rule as /salud (isValidClvSample), CLV = taken / close − 1.
  const legs = clv
    .map((r) => ({
      takenOdds: r.odds,
      closingOdds: r.closingOdds!,
      createdAtMs: r.createdAt.getTime(),
      closingOddsAtMs: r.closingOddsAt!.getTime(),
      kickoffMs: r.fixture.matchDate.getTime(),
    }))
    .filter(pm.isValidClvSample);
  const rate = pm.computeClvRate(legs);
  const meanClv = legs.reduce((a, l) => a + l.takenOdds / l.closingOdds - 1, 0) / Math.max(1, legs.length);
  console.log(`- Muestras válidas (regla de /salud): ${legs.length}; CLV medio ${legs.length ? (meanClv * 100).toFixed(2) + " %" : "—"}; baten ${rate.beats} de ${rate.compared} (empates ${rate.pushes})`);

  // Out-of-sample: fit on kickoff < split, score on kickoff >= split (several splits).
  for (const day of arg("splits", "2026-09-01,2026-09-15,2026-10-01").split(",")) {
    const split = Date.parse(`${day}T00:00:00Z`);
    const train = picks.filter((p) => p.kickoffMs < split);
    const test = picks.filter((p) => p.kickoffMs >= split);
    console.log(`
## Backtest out-of-sample: train ${train.length} (< ${day}), test ${test.length}
`);
    console.log("| Corrección | p media | acierto | sesgo pp | Brier | log-loss |");
    console.log("|---|---|---|---|---|---|");
    const fitted = m.fitCalibration(train);
    const platt = fitPlatt(train);
    const offset = fitOffset(train);
    const candidates: Array<[string, (p: SettledPick) => number]> = [
      ["Sin corrección", (p) => p.p],
      ["Implícita (1/cuota)", (p) => (m.isFairOddsPick(p) ? p.p : 1 / p.odds)],
      ["Platt global (a + b·logit p)", (p) => m.sigmoid(platt.a + platt.b * m.logit(p.p))],
      ["Offset logit global", (p) => m.sigmoid(m.logit(p.p) + offset)],
      ["Temperatura global (b·logit p)", (p) => m.applyTemperature(p.p, fitted.global)],
      ["Temperatura por familia (encogida)", (p) => m.calibratedProbability(p.p, p.market, fitted)],
    ];
    for (const [name, f] of candidates) {
      const s = m.summarize(test.map((p) => ({ ...p, p: f(p) })));
      console.log(`| ${name} | ${pct(s.meanP)} | ${pct(s.hitRate)} | ${s.biasPp.toFixed(1)} | ${s.brier.toFixed(4)} | ${s.logLoss.toFixed(4)} |`);
    }
    // Selection effect: which test picks still clear the +3 % value margin once calibrated?
    const yieldOf = (list: SettledPick[]) =>
      list.length ? list.reduce((a, k) => a + (k.won ? k.odds - 1 : -1), 0) / list.length : 0;
    const keep = test.filter((k) => m.calibratedProbability(k.p, k.market, fitted) * k.odds >= 1.03);
    const drop = test.filter((k) => !keep.includes(k));
    for (const [name, list] of [["Siguen siendo value (calibrada)", keep], ["Dejan de ser value", drop]] as const) {
      const s = m.summarize(list);
      console.log(`
- ${name}: n ${s.n}, acierto ${pct(s.hitRate)} %, implícita ${pct(s.meanImplied)} %, yield ${pct(yieldOf(list))} %`);
    }
    console.log(`
Platt: a ${platt.a.toFixed(3)}, b ${platt.b.toFixed(3)}. offset global ${offset.toFixed(3)}. Temperaturas: global ${fitted.global.toFixed(3)}; ` +
      Object.entries(fitted.groups).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(", "));
  }
  const all = m.fitCalibration(picks);
  console.log(`
Temperaturas con toda la muestra: global ${all.global.toFixed(3)}; ` +
    Object.entries(all.groups).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(", "));

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
