/**
 * Calibration metrics, market anchor (F10) and the safe-pick gate (fixtures only, no Neon).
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
import { devig, parseFixtureOdds } from "../lib/odds-mapper";
import { buildScoreMatrix, estimateExpectedGoals, marketExpectedGoals, matchOutcomeProbabilities, overUnderProbability, predictMatchMarkets } from "../lib/poisson";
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

// ─── 3. Temperature: monotone and complement-coherent ───────────────────────
const shape = { global: 0.3, groups: {} };
assert(calibratedProbability(0.9, "over_2_5", shape) < calibratedProbability(0.92, "over_2_5", shape), "monotone in p");
assert(
  near(calibratedProbability(0.08, "home", shape), 1 - calibratedProbability(0.92, "home", shape), 1e-12),
  "p and 1 − p shrink alike"
);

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
const gate = { minSafeProbability: 0.5, minSafeOdds: 1.1, maxSafeOdds: 3 };
const fair = { home: 0.58, draw: 0.24, away: 0.18, over_2_5: 0.55, home_over_1_5: 0.5, ht_over_0_5: 0.8 };
const { markets } = predictMatchMarkets({ ...match, odds: { ...match.odds, htOver05: 1.4, fair } }, gate);
const teamGoals = markets.find((m) => m.market === "home_over_1_5");
const home = markets.find((m) => m.market === "home");
assert(teamGoals?.isValueBet && !teamGoals.isSafePick, "a heuristic market with value is still not a safe pick");
const htOver = markets.find((m) => m.market === "ht_over_0_5");
assert(htOver?.isValueBet && !htOver.isSafePick, "first-half markets stay out of the safe picks");
assert(home?.isSafePick && home.modelProbability === 0.58, "value against the margin-free market is, at that exact probability");
assert(
  predictMatchMarkets(match, gate).markets.every((m) => !m.isSafePick),
  "without a margin-free price our own estimate never makes a safe pick"
);

// ─── 6. No bookmaker line (POISSON_FAIR_ODDS) → never a safe pick ───────────
const bare = predictMatchMarkets({ ...match, id: "live-9002", odds: Object.fromEntries(Object.keys(match.odds).map((k) => [k, 0])) as unknown as Match["odds"] }, {
  minSafeProbability: 0.6,
  minSafeOdds: 1.01,
  maxSafeOdds: 3,
});
assert(bare.contextFlags.includes("POISSON_FAIR_ODDS"), "bare match priced with fair odds");
assert(bare.markets.every((m) => !m.isSafePick), "fair-odds markets are never safe picks");

// ─── 7. Market anchor (F10): odds mapping, margin removal, implied λ ────────
const bet = (id: number, name: string, values: Record<string, number>) => ({
  id,
  name,
  values: Object.entries(values).map(([value, odd]) => ({ value, odd: String(odd) })),
});
const board = parseFixtureOdds({
  fixture: { id: 1 },
  bookmakers: [
    {
      id: 8,
      name: "Bet365",
      bets: [
        bet(1, "Match Winner", { Home: 1.9, Draw: 3.8, Away: 3.75 }),
        bet(2, "Home/Away", { Home: 1.4, Away: 2.75 }),
        bet(8, "Both Teams Score", { Yes: 1.7, No: 2.1 }),
        bet(13, "First Half Winner", { Home: 2.4, Draw: 2.38, Away: 4 }),
        bet(16, "Total - Home", { "Over 0.5": 1.2, "Under 0.5": 4.3 }),
        bet(21, "Odd/Even", { Odd: 1.95, Even: 1.85 }),
      ],
    },
    { id: 4, name: "Pinnacle", bets: [bet(1, "Match Winner", { Home: 2, Draw: 3.9, Away: 3.8 })] },
  ],
});
assert(board?.fair, "board parsed with fair probabilities");
assert(board.dnbHome === 1.4 && board.dnbAway === 2.75, "draw no bet is bet 2, not First Half Winner (13)");
assert(board.homeScores === 1.2, "home scores is team total over 0.5, not Odd/Even (21)");
assert(board.home === 1.9 && near(board.fair.home!, devig([2, 3.9, 3.8])[0], 1e-12), "shown odds: Bet365; fair price: Pinnacle");
assert(near(board.fair.btts_yes! + board.fair.btts_no!, 1, 1e-12), "markets Pinnacle lacks fall back to the shown book");
assert(near(devig([2, 3.9, 3.8]).reduce((a, b) => a + b, 0), 1, 1e-9), "margin removed");

const lone = (bets: ReturnType<typeof bet>[], sharpBets?: ReturnType<typeof bet>[]) =>
  parseFixtureOdds({
    fixture: { id: 2 },
    bookmakers: [{ id: 8, name: "Bet365", bets }, ...(sharpBets ? [{ id: 4, name: "Pinnacle", bets: sharpBets }] : [])],
  });
const winner = bet(1, "Match Winner", { Home: 1.9, Draw: 3.8, Away: 3.75 });
const dc = bet(12, "Double Chance", { "Home/Draw": 1.3, "Home/Away": 1.28, "Draw/Away": 1.95 });
const noSharp = lone([winner, dc]);
assert(noSharp?.fair?.home && noSharp.fair["1x"] == null && noSharp.fair.dnb_home == null, "no Pinnacle: a book is never value against itself");
assert(lone([winner, dc], [winner])?.fair?.["1x"] != null, "real double chance line + Pinnacle: comparable");
const noDc = lone([winner], [winner]);
assert(noDc?.fair && noDc.fair["1x"] == null && noDc.fair.x2 == null, "synthetic double chance price never counts as value");

const truth = buildScoreMatrix(1.7, 1.1);
const back = marketExpectedGoals({
  ...matchOutcomeProbabilities(truth),
  over_1_5: overUnderProbability(truth, 1.5),
  over_2_5: overUnderProbability(truth, 2.5),
});
assert(back && near(back.home, 1.7, 0.03) && near(back.away, 1.1, 0.03), `implied λ round-trips, got ${JSON.stringify(back)}`);

// Two league-average sides must land on the league means: the old normalizers gave ≈ 2.05 / 0.91.
const plain = (name: string) => ({ name, shortName: name, form: [], goalsScoredAvg: 1.4, goalsConcededAvg: 1.4, homeGoalsScoredAvg: 1.55, homeGoalsConcededAvg: 1.28, awayGoalsScoredAvg: 1.28, awayGoalsConcededAvg: 1.55 });
const average = estimateExpectedGoals({ ...match, home: plain("Avg A"), away: plain("Avg B"), h2h: { homeWins: 0, draws: 0, awayWins: 0, avgGoals: 0 } });
assert(near(average.home, 1.55, 0.01) && near(average.away, 1.28, 0.01), `average sides → league means, got ${JSON.stringify(average)}`);

console.log("OK verify-calibration");
