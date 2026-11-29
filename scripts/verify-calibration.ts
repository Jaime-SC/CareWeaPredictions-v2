/**
 * F5 probability calibration + heuristic-market gate (fixtures only, no Neon).
 * Usage: npx tsx scripts/verify-calibration.ts
 */
import {
  calibratedProbability,
  fitCalibration,
  fitTemperature,
  isFairOddsPick,
  logit,
  marketFamily,
  sigmoid,
  summarize,
  wilsonInterval,
  type SettledPick,
} from "../lib/probability-calibration";
import { predictMatchMarkets } from "../lib/poisson";
import type { Match } from "../lib/types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

// ─── 1. Temperature fit recovers the true b on synthetic picks ──────────────
// Deterministic: for each raw p, the outcome frequency is exactly σ(0.3·logit p).
const synthetic: SettledPick[] = [];
for (const p of [0.82, 0.86, 0.9, 0.92, 0.95]) {
  const truth = sigmoid(0.3 * logit(p));
  for (let i = 0; i < 200; i++) {
    synthetic.push({ market: "over_1_5", p, odds: 1.3, won: i < Math.round(truth * 200), kickoffMs: 0 });
  }
}
assert(near(fitTemperature(synthetic), 0.3, 0.02), `fitTemperature ≈ 0.3, got ${fitTemperature(synthetic)}`);
assert(fitTemperature([]) === 1, "no data → identity");

// ─── 2. Shrinkage: a family with few picks stays near the global b ──────────
const fewDouble: SettledPick[] = [0, 1, 2].map((i) => ({ market: "1x", p: 0.9, odds: 1.3, won: i === 0, kickoffMs: 0 }));
const fit = fitCalibration([...synthetic, ...fewDouble]);
assert(
  Math.abs(fit.groups.double - fit.global) < Math.abs(fitTemperature(fewDouble) - fit.global),
  "3-pick family is pulled toward the global temperature"
);

// ─── 3. Shipped constants: honest, monotone, complement-coherent ────────────
const goals92 = calibratedProbability(0.92, "over_1_5");
assert(goals92 > 0.62 && goals92 < 0.74, `raw 0.92 goals → ~0.68, got ${goals92}`);
assert(calibratedProbability(0.92, "1x") < 0.6, "double chance 0.92 → < 0.6 (it misses the market by −9 pp)");
assert(calibratedProbability(0.9, "over_2_5") < goals92, "monotone in raw p");
assert(
  near(calibratedProbability(0.08, "over_2_5"), 1 - calibratedProbability(0.92, "over_2_5"), 1e-12),
  "p and 1 − p shrink alike"
);
assert(near(calibratedProbability(0.5, "home"), 0.5, 1e-12), "0.5 stays 0.5");

// ─── 4. Metrics helpers ─────────────────────────────────────────────────────
const s = summarize([
  { market: "x", p: 0.9, odds: 1.25, won: true, kickoffMs: 0 },
  { market: "x", p: 0.9, odds: 1.25, won: false, kickoffMs: 0 },
]);
assert(near(s.biasPp, 40, 1e-9) && near(s.meanImplied, 0.8, 1e-9), "bias +40 pp, implied 0.8");
const [lo, hi] = wilsonInterval(71, 100);
assert(lo < 0.71 && hi > 0.71 && near(hi - lo, 0.175, 0.01), "Wilson 95 % around 71/100");
assert(isFairOddsPick({ p: 0.8, odds: 1.25 }) && !isFairOddsPick({ p: 0.8, odds: 1.4 }), "fair-odds detection");

// ─── 5. Heuristic markets never become safe picks ───────────────────────────
assert(marketFamily("home_over_1_5").heuristic && marketFamily("corners_over_8_5").heuristic, "heuristic families");
const match: Match = {
  id: "live-9001",
  league: "premier-league",
  leagueName: "Premier League",
  kickoff: "2026-04-10T18:00:00.000Z",
  home: { name: "Calib Home", shortName: "CH", form: ["W", "W", "D", "W", "L"], goalsScoredAvg: 2.4, goalsConcededAvg: 0.7, homeGoalsScoredAvg: 2.8, homeGoalsConcededAvg: 0.6 },
  away: { name: "Calib Away", shortName: "CA", form: ["L", "D", "L", "W", "L"], goalsScoredAvg: 0.9, goalsConcededAvg: 1.5, awayGoalsScoredAvg: 0.8, awayGoalsConcededAvg: 1.6 },
  h2h: { homeWins: 3, draws: 1, awayWins: 1, avgGoals: 2.6 },
  odds: { home: 1.9, draw: 3.4, away: 4.0, doubleChance1X: 1.22, doubleChanceX2: 1.35, over05: 1.06, over15: 1.18, over25: 1.7, under35: 1.25, under45: 1.12, homeScores: 1.2, awayScores: 1.35, homeOver15: 2.4, awayOver15: 2.1, dnbHome: 1.4, dnbAway: 2.0, bttsYes: 1.65, bttsNo: 2.1 },
};
const { markets } = predictMatchMarkets(match, { minSafeProbability: 0.6, minSafeOdds: 1.1, maxSafeOdds: 3 });
const teamGoals = markets.find((m) => m.market === "home_over_1_5");
const home = markets.find((m) => m.market === "home");
assert(teamGoals && teamGoals.isValueBet && teamGoals.rawProbability >= 0.6, "team +1,5 clears value and the floor");
assert(!teamGoals.isSafePick, "…but a heuristic market is not a safe pick");
assert(home?.isSafePick, "a Poisson market with the same conditions is");
assert(home.rawProbability > home.modelProbability, "rawProbability keeps the uncalibrated score");

// ─── 6. No bookmaker line (POISSON_FAIR_ODDS) → never a safe pick ───────────
const bare = predictMatchMarkets({ ...match, id: "live-9002", odds: Object.fromEntries(Object.keys(match.odds).map((k) => [k, 0])) as unknown as Match["odds"] }, {
  minSafeProbability: 0.6,
  minSafeOdds: 1.01,
  maxSafeOdds: 3,
});
assert(bare.contextFlags.includes("POISSON_FAIR_ODDS"), "bare match priced with fair odds");
assert(bare.markets.every((m) => !m.isSafePick), "fair-odds markets are never safe picks");

console.log("OK verify-calibration");
