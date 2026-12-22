import type { MarketPrediction, MarketType, Match, MatchOdds } from "./types";
import {
  applyContextToMarkets,
  injuryLambdaFactors,
  isHighRiskDerby,
  isMarketBlockedByDerby,
} from "./context-engine";
import {
  applyKnockoutLambdaAdjustments,
  applyKnockoutMarketAdjustments,
  evaluateKnockoutContext,
  knockoutMarketLabel,
  toKnockoutContext,
} from "./knockout-engine";
import {
  getLeagueWeight,
  getMarketWeight,
  loadModelWeights,
  type ModelWeights,
} from "./model-weights";
import {
  PHASE2_ODDS_KEY,
  phase2MarketProbs,
} from "./phase2-markets";
import { getJugaBetLabel } from "./jugabet-labels";
import { logit, marketFamily } from "./probability-calibration";
import {
  applyTeamProfileCalibration,
  clampHistoricalBoost,
  keyAbsenceLambdaFactorForSide,
  peekTeamProfile,
  peekTeamProfileAt,
} from "./team-profiler";
import { isValueBet, valueMarginPercent } from "./value-finder";
import { failsMarketSanity } from "./filters";
import { applyStandingsAwayPenalty } from "./standings";
import { parseLeagueId } from "../config/allowed-leagues";
import {
  peekTimesfmForecast,
  peekTimesfmForecastAt,
  timesfmRatioMult,
  type TimesfmForecastSnapshot,
} from "./timesfm-forecast";
import {
  predictSecondaryMarkets,
  resolveRefereeStrictness,
} from "./secondary-markets";

const MAX_GOALS = 8;

/** Hard floor: reject low-yield book lines (e.g. 1.15–1.35). */
export const MIN_SELECTION_ODDS = 1.4;

/** Minimum positive EV: valueMargin = (bookOdds / fairOdds) − 1. */
export const MIN_VALUE_MARGIN = 0.03;
/** Mean goals per side in the allowed leagues, rounded (1.56 / 1.26 over 1,493 matches, Aug–Oct 2026). */
const MEAN_HOME_GOALS = 1.55;
const MEAN_AWAY_GOALS = 1.28;
/** Prior matches at league average; the averages cover the last 5 per venue, so 1/3 of the gap survives. */
// shortcut: assumes 5 matches behind every average; TeamStats carries no count. Add one if short histories matter.
const STRENGTH_SHRINK = 5 / (5 + 10);

/** Avoid divide-by-zero / empty stub averages collapsing every match to the same λ. */
function safeRatio(value: number, leagueAvg: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  if (!Number.isFinite(leagueAvg) || leagueAvg <= 0) return 1;
  return value / leagueAvg;
}

/**
 * Poisson PMF via recurrence: P(0)=e^{-λ}, P(k)=P(k-1)·λ/k.
 * Avoids factorial + Math.pow allocations on the hot path.
 */
export function poissonPmf(k: number, lambda: number): number {
  if (k < 0) return 0;
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p = (p * lambda) / i;
  return p;
}

/** Precompute P(0..maxK) once per λ for score-matrix builds. */
function poissonPmfArray(lambda: number, maxK: number): number[] {
  const out = new Array<number>(maxK + 1);
  if (lambda <= 0) {
    out[0] = 1;
    for (let k = 1; k <= maxK; k++) out[k] = 0;
    return out;
  }
  out[0] = Math.exp(-lambda);
  for (let k = 1; k <= maxK; k++) {
    out[k] = (out[k - 1] * lambda) / k;
  }
  return out;
}

/** Soft form factor from recent points (kept mild so streak rule stays primary). */
function formLambdaFactor(form: ("W" | "D" | "L")[]): number {
  if (!form.length) return 1;
  const pts = form.reduce(
    (s, r) => s + (r === "W" ? 3 : r === "D" ? 1 : 0),
    0
  );
  const maxPts = Math.max(1, Math.min(form.length, 5) * 3);
  return 0.92 + (pts / maxPts) * 0.16;
}

/** λ pair whose score matrix best reproduces the margin-free market (least squares on logit). */
export function marketExpectedGoals(
  fair: MatchOdds["fair"]
): { home: number; away: number } | null {
  if (!fair?.home || !fair.away) return null;
  const targets = (["home", "away", "over_1_5", "over_2_5", "under_3_5"] as const)
    .filter((m) => fair[m] != null)
    .map((m) => [m, logit(fair[m]!)] as const);
  const error = (h: number, a: number) => {
    const p = marketProbsFromMatrix(buildScoreMatrix(h, a));
    return targets.reduce((s, [m, z]) => s + (logit(p[m]) - z) ** 2, 0);
  };
  let home = MEAN_HOME_GOALS;
  let away = MEAN_AWAY_GOALS;
  let best = error(home, away);
  for (let step = 0.4; step > 0.004; ) {
    let moved = false;
    for (const [dh, da] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const h = Math.min(4.5, Math.max(0.1, home + dh * step));
      const a = Math.min(4.5, Math.max(0.1, away + da * step));
      const e = error(h, a);
      if (e < best) [home, away, best, moved] = [h, a, e, true];
    }
    if (!moved) step /= 2;
  }
  return { home: Number(home.toFixed(3)), away: Number(away.toFixed(3)) };
}

/**
 * Expected goals (λ). With a bookmaker board: the λ implied by the margin-free market, which already prices form,
 * absences and weather. Without one: shrunk venue attack × rival defense, plus the context factors below.
 */
export function estimateExpectedGoals(
  match: Match,
  options?: { asOf?: Date }
): {
  home: number;
  away: number;
} {
  const market = marketExpectedGoals(match.odds?.fair);
  if (market) return market;

  const homeAvg = MEAN_HOME_GOALS;
  const awayAvg = MEAN_AWAY_GOALS;
  const strength = (value: number, avg: number) =>
    1 + (safeRatio(value, avg) - 1) * STRENGTH_SHRINK;

  // Goals an away side concedes are home goals (and vice versa): each ratio uses the scoring side's mean.
  // The venue means already carry home advantage.
  let lambdaHome =
    homeAvg *
    strength(match.home.homeGoalsScoredAvg ?? match.home.goalsScoredAvg, homeAvg) *
    strength(match.away.awayGoalsConcededAvg ?? match.away.goalsConcededAvg, homeAvg);
  let lambdaAway =
    awayAvg *
    strength(match.away.awayGoalsScoredAvg ?? match.away.goalsScoredAvg, awayAvg) *
    strength(match.home.homeGoalsConcededAvg ?? match.home.goalsConcededAvg, awayAvg);

  // Key absences: −5%…−8% on attack / defensive ratings
  const inj = injuryLambdaFactors(match);
  lambdaHome *= inj.homeAttack * inj.awayDefense;
  lambdaAway *= inj.awayAttack * inj.homeDefense;

  // TeamProfile / match injuries: −15% λ when key absences detected
  lambdaHome *= keyAbsenceLambdaFactorForSide(
    match.home.id,
    match.home.injuries,
    options?.asOf
  );
  lambdaAway *= keyAbsenceLambdaFactorForSide(
    match.away.id,
    match.away.injuries,
    options?.asOf
  );

  // Open-Meteo: heavy rain / snow → total xG × 0.90
  const weatherFactor = match.weather?.factor ?? 1;
  if (weatherFactor > 0 && weatherFactor < 1) {
    lambdaHome *= weatherFactor;
    lambdaAway *= weatherFactor;
  }

  lambdaHome *= formLambdaFactor(match.home.form);
  lambdaAway *= formLambdaFactor(match.away.form);

  // H2H soft prior
  const h2hHomeRate =
    match.h2h.homeWins + match.h2h.draws + match.h2h.awayWins > 0
      ? (match.h2h.homeWins + 0.5 * match.h2h.draws) /
        (match.h2h.homeWins + match.h2h.draws + match.h2h.awayWins)
      : 0.5;

  const h2hShare = Math.min(0.15, match.h2h.avgGoals / 20);
  const h2hHomeGoals = match.h2h.avgGoals * (0.45 + h2hHomeRate * 0.2);
  const h2hAwayGoals = match.h2h.avgGoals - h2hHomeGoals;
  lambdaHome = lambdaHome * (1 - h2hShare) + h2hHomeGoals * h2hShare;
  lambdaAway = lambdaAway * (1 - h2hShare) + h2hAwayGoals * h2hShare;

  const knockoutLambda = applyKnockoutLambdaAdjustments(match, {
    home: lambdaHome,
    away: lambdaAway,
  });
  lambdaHome = knockoutLambda.home;
  lambdaAway = knockoutLambda.away;

  // TimesFM t+1 soft blend (±8%); fail-open identity when missing
  const asOf = options?.asOf;
  const homeTf: TimesfmForecastSnapshot | null =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTimesfmForecastAt(match.home.id, asOf)
      : peekTimesfmForecast(match.home.id);
  const awayTf: TimesfmForecastSnapshot | null =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTimesfmForecastAt(match.away.id, asOf)
      : peekTimesfmForecast(match.away.id);

  const homeBaselineAtk =
    match.home.homeGoalsScoredAvg ?? match.home.goalsScoredAvg ?? homeAvg;
  const awayBaselineAtk =
    match.away.awayGoalsScoredAvg ?? match.away.goalsScoredAvg ?? awayAvg;
  const homeBaselineDef =
    match.home.homeGoalsConcededAvg ?? match.home.goalsConcededAvg ?? awayAvg;
  const awayBaselineDef =
    match.away.awayGoalsConcededAvg ?? match.away.goalsConcededAvg ?? homeAvg;

  lambdaHome *=
    timesfmRatioMult(homeTf?.timesfmXgScored, homeBaselineAtk) *
    timesfmRatioMult(awayTf?.timesfmXgConceded, awayBaselineDef);
  lambdaAway *=
    timesfmRatioMult(awayTf?.timesfmXgScored, awayBaselineAtk) *
    timesfmRatioMult(homeTf?.timesfmXgConceded, homeBaselineDef);

  return {
    home: Math.max(0.2, Math.min(4.5, Number(lambdaHome.toFixed(3)))),
    away: Math.max(0.2, Math.min(4.5, Number(lambdaAway.toFixed(3)))),
  };
}

/**
 * Dixon-Coles style low-score correlation adjustment.
 * τ adjusts joint probabilities for 0-0, 1-0, 0-1, 1-1.
 */
function dixonColesTau(
  homeGoals: number,
  awayGoals: number,
  lambdaHome: number,
  lambdaAway: number,
  rho = -0.08
): number {
  if (homeGoals === 0 && awayGoals === 0) {
    return 1 - lambdaHome * lambdaAway * rho;
  }
  if (homeGoals === 0 && awayGoals === 1) {
    return 1 + lambdaHome * rho;
  }
  if (homeGoals === 1 && awayGoals === 0) {
    return 1 + lambdaAway * rho;
  }
  if (homeGoals === 1 && awayGoals === 1) {
    return 1 - rho;
  }
  return 1;
}

/** Build score matrix with Dixon-Coles adjustment, then normalize */
export function buildScoreMatrix(
  lambdaHome: number,
  lambdaAway: number
): number[][] {
  const homePmf = poissonPmfArray(lambdaHome, MAX_GOALS);
  const awayPmf = poissonPmfArray(lambdaAway, MAX_GOALS);
  const matrix: number[][] = new Array(MAX_GOALS + 1);
  let total = 0;

  for (let h = 0; h <= MAX_GOALS; h++) {
    const row = new Array<number>(MAX_GOALS + 1);
    const ph = homePmf[h];
    for (let a = 0; a <= MAX_GOALS; a++) {
      const raw =
        ph * awayPmf[a] * dixonColesTau(h, a, lambdaHome, lambdaAway);
      const cell = Math.max(0, raw);
      row[a] = cell;
      total += cell;
    }
    matrix[h] = row;
  }

  if (total > 0) {
    const inv = 1 / total;
    for (let h = 0; h <= MAX_GOALS; h++) {
      for (let a = 0; a <= MAX_GOALS; a++) {
        matrix[h][a] *= inv;
      }
    }
  }

  return matrix;
}

/** Single 9×9 pass → goal / 1X2 market base probabilities. */
function marketProbsFromMatrix(matrix: number[][]): Record<MarketType, number> {
  let home = 0;
  let draw = 0;
  let away = 0;
  let over05 = 0;
  let over15 = 0;
  let over25 = 0;
  let under35 = 0;
  let under45 = 0;
  let homeScores = 0;
  let awayScores = 0;
  let homeOver15 = 0;
  let awayOver15 = 0;
  let bttsYes = 0;

  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      const p = matrix[h][a];
      const goals = h + a;
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
      if (goals > 0.5) over05 += p;
      if (goals > 1.5) over15 += p;
      if (goals > 2.5) over25 += p;
      if (goals <= 3.5) under35 += p;
      if (goals <= 4.5) under45 += p;
      if (h >= 1) homeScores += p;
      if (a >= 1) awayScores += p;
      if (h > 1.5) homeOver15 += p;
      if (a > 1.5) awayOver15 += p;
      if (h >= 1 && a >= 1) bttsYes += p;
    }
  }

  const decisive = home + away;
  return {
    home,
    draw,
    away,
    "1x": home + draw,
    x2: away + draw,
    over_0_5: over05,
    over_1_5: over15,
    over_2_5: over25,
    under_3_5: under35,
    under_4_5: under45,
    home_scores: homeScores,
    away_scores: awayScores,
    home_over_1_5: homeOver15,
    away_over_1_5: awayOver15,
    dnb_home: decisive > 0 ? home / decisive : 0.5,
    dnb_away: decisive > 0 ? away / decisive : 0.5,
    btts_yes: bttsYes,
    btts_no: Math.max(0, 1 - bttsYes),
  } as Record<MarketType, number>;
}

export function matchOutcomeProbabilities(matrix: number[][]): {
  home: number;
  draw: number;
  away: number;
} {
  let home = 0;
  let draw = 0;
  let away = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      const p = matrix[h][a];
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
    }
  }
  return { home, draw, away };
}

export function overUnderProbability(
  matrix: number[][],
  line: number
): number {
  let over = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      if (h + a > line) over += matrix[h][a];
    }
  }
  return over;
}

/** P(team goals > line), e.g. team total over 1.5 → line=1.5 */
export function teamOverProbability(
  matrix: number[][],
  side: "home" | "away",
  line = 1.5
): number {
  let p = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    for (let a = 0; a <= MAX_GOALS; a++) {
      if (side === "home" ? h > line : a > line) p += matrix[h][a];
    }
  }
  return p;
}

export function impliedProbability(odds: number): number {
  if (odds <= 1) return 1;
  return 1 / odds;
}

export function calculateEdge(
  modelProbability: number,
  odds: number
): number {
  return modelProbability - impliedProbability(odds);
}

const MARKET_LABELS: Partial<Record<MarketType, string>> = {
  // Generic (no team names) — prefer getJugaBetLabel / jugaBetMarketLabel with teams.
  home: "Resultado → Local",
  draw: "Resultado → Empate",
  away: "Resultado → Visitante",
  "1x": "Doble oportunidad → Gana o empata Local",
  x2: "Doble oportunidad → Gana o empata Visitante",
  over_0_5: "Total de goles → Más de 0.5",
  over_1_5: "Total de goles → Más de 1.5",
  over_2_5: "Total de goles → Más de 2.5",
  under_3_5: "Total de goles → Menos de 3.5",
  under_4_5: "Total de goles → Menos de 4.5",
  home_scores: "Local total → Más de 0.5 goles",
  away_scores: "Visitante total → Más de 0.5 goles",
  home_over_1_5: "Local total → Más de 1.5 goles",
  away_over_1_5: "Visitante total → Más de 1.5 goles",
  dnb_home: "Apuesta sin empate → Local",
  dnb_away: "Apuesta sin empate → Visitante",
  btts_yes: "Ambos equipos marcan → Sí",
  btts_no: "Ambos equipos marcan → No",
};

/** JugaBet-style slip label (team names for team totals). */
export function jugaBetMarketLabel(
  market: MarketType,
  homeTeam: string,
  awayTeam: string
): string {
  return getJugaBetLabel(market, { homeTeam, awayTeam });
}

const GOAL_ODDS_KEY = {
  home: "home",
  draw: "draw",
  away: "away",
  "1x": "doubleChance1X",
  x2: "doubleChanceX2",
  over_0_5: "over05",
  over_1_5: "over15",
  over_2_5: "over25",
  under_3_5: "under35",
  under_4_5: "under45",
  home_scores: "homeScores",
  away_scores: "awayScores",
  home_over_1_5: "homeOver15",
  away_over_1_5: "awayOver15",
  dnb_home: "dnbHome",
  dnb_away: "dnbAway",
  btts_yes: "bttsYes",
  btts_no: "bttsNo",
} as const satisfies Record<string, keyof MatchOdds>;

const MARKET_ODDS_KEY = {
  ...GOAL_ODDS_KEY,
  ...PHASE2_ODDS_KEY,
} as Record<MarketType, keyof MatchOdds>;

export function oddsForMarket(odds: MatchOdds, market: MarketType): number {
  const value = Number(odds[MARKET_ODDS_KEY[market]] ?? 0);
  // Reject sentinel / missing book lines so they never look like valid 1.28 stubs
  return Number.isFinite(value) && value > 1 ? value : 0;
}

/** True when the match carries usable bookmaker 1X2 + DC lines. */
export function hasBookmakerOdds(odds: MatchOdds): boolean {
  return (
    odds.home > 1 &&
    odds.draw > 1 &&
    odds.away > 1 &&
    odds.doubleChance1X > 1
  );
}

/** Fair decimal odds from a model probability (small overround). */
export function fairDecimalOdds(probability: number, margin = 1.03): number {
  const p = Math.min(0.97, Math.max(0.05, probability));
  return Number(Math.max(1.05, margin / p).toFixed(3));
}

export function predictMatchMarkets(
  match: Match,
  options?: {
    minSafeProbability?: number;
    minSafeOdds?: number;
    maxSafeOdds?: number;
    /** Temporal cutoff — uses warmed peekTeamProfileAt when set. */
    asOf?: Date;
    /** Walk-forward / REPLAY snapshot — never persisted. */
    weights?: ModelWeights;
    /** Pre-computed rivalry/friction multiplier for xCard engine. */
    rivalryMultiplier?: number;
  }
): {
  expectedGoals: { home: number; away: number };
  markets: MarketPrediction[];
  isDerby: boolean;
  contextFlags: string[];
  contextNotes: string[];
} {
  const derby = isHighRiskDerby(match);
  const knockoutEval = evaluateKnockoutContext(match);
  const knockoutContext = toKnockoutContext(knockoutEval);
  const usedFairOdds = !hasBookmakerOdds(match.odds);

  const weights = options?.weights ?? loadModelWeights();
  const leagueCfg = getLeagueWeight(
    match.leagueName,
    weights,
    match.leagueId
  );
  const minProb = options?.minSafeProbability ?? 0.5;
  const minOdds = Math.max(
    MIN_SELECTION_ODDS,
    options?.minSafeOdds ?? weights.global.defaultMinOdds,
    leagueCfg.minOdds || weights.global.defaultMinOdds
  );
  const maxOdds = options?.maxSafeOdds ?? 1.85;

  const asOf = options?.asOf;
  const xg = estimateExpectedGoals(match, { asOf });
  const matrix = buildScoreMatrix(xg.home, xg.away);
  const goalProbs = marketProbsFromMatrix(matrix);
  const homeProfile =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTeamProfileAt(match.home.id, asOf)
      : peekTeamProfile(match.home.id);
  const awayProfile =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTeamProfileAt(match.away.id, asOf)
      : peekTeamProfile(match.away.id);
  const homeTimesfm =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTimesfmForecastAt(match.home.id, asOf)
      : peekTimesfmForecast(match.home.id);
  const awayTimesfm =
    asOf != null && Number.isFinite(asOf.getTime())
      ? peekTimesfmForecastAt(match.away.id, asOf)
      : peekTimesfmForecast(match.away.id);
  const phase2Probs = phase2MarketProbs(match, xg, {
    home: homeProfile,
    away: awayProfile,
  });
  const secondaryProbs = predictSecondaryMarkets({
    homeProfile,
    awayProfile,
    homeTimesfm,
    awayTimesfm,
    refereeStrictness: resolveRefereeStrictness(
      match.referee,
      parseLeagueId(match.leagueId)
    ),
    rivalryMultiplier: options?.rivalryMultiplier,
    fixture: {
      leagueId: parseLeagueId(match.leagueId),
      isDerby: derby,
      roundLabel: match.round,
    },
  });
  const baseProbs = {
    ...goalProbs,
    ...phase2Probs,
    ...secondaryProbs,
  } as Record<MarketType, number>;

  const ctx = applyContextToMarkets(match, baseProbs);
  const knockoutProbs = applyKnockoutMarketAdjustments(match, ctx.probs);
  const profileCal = applyTeamProfileCalibration(
    knockoutProbs,
    homeProfile,
    awayProfile,
    asOf?.getTime() ?? Date.now()
  );
  const profileProbs = { ...baseProbs, ...profileCal.probs };
  if (profileCal.flags.length > 0) {
    for (const market of Object.keys(baseProbs) as MarketType[]) {
      profileProbs[market] = clampHistoricalBoost(
        knockoutProbs[market] ?? baseProbs[market],
        profileProbs[market] ?? 0
      );
    }
  }
  const standingsCal = applyStandingsAwayPenalty(
    profileProbs,
    match.standings
  );
  // The market already prices context: with a board, its margin-free probability replaces every heuristic.
  const fair = usedFairOdds ? undefined : match.odds.fair;
  const probs = fair ? { ...baseProbs, ...fair } : standingsCal.probs;
  const resolved = match;

  const knockoutFlags = knockoutEval.flags;
  const mergedFlags = [
    ...new Set([
      ...ctx.contextFlags,
      ...knockoutFlags,
      ...profileCal.flags,
      ...standingsCal.flags,
      ...(usedFairOdds ? ["POISSON_FAIR_ODDS"] : []),
      ...(resolved.weather?.factor != null && resolved.weather.factor < 1
        ? ["WEATHER_ADVERSE"]
        : []),
    ]),
  ];
  const mergedNotes = [
    ...(knockoutContext
      ? [...ctx.contextNotes, knockoutContext.note]
      : ctx.contextNotes),
    ...profileCal.notes,
    ...standingsCal.notes,
    ...(usedFairOdds
      ? ["Cuotas estimadas por Poisson (sin board de casa de apuestas)"]
      : []),
    ...(resolved.weather?.alert ? [resolved.weather.alert] : []),
  ];

  const markets: MarketPrediction[] = (
    Object.keys(probs) as MarketType[]
  ).map((market) => {
    const mktCfg = getMarketWeight(market, weights);
    const modelProbability = Math.min(1, Math.max(0, probs[market] ?? 0));
    const odds = usedFairOdds
      ? fairDecimalOdds(modelProbability, 1)
      : oddsForMarket(resolved.odds, market);
    const blockedByDerby = isMarketBlockedByDerby(resolved, market);
    const implied = impliedProbability(odds);
    const edge = modelProbability - implied;
    const valuePct = valueMarginPercent(modelProbability, odds);
    const sanity = usedFairOdds
      ? { fail: false, flags: [] as string[] }
      : failsMarketSanity(resolved, market, modelProbability, odds);
    const marketCtx = ctx.perMarket[market];
    const marketFlags = [
      ...(marketCtx?.contextFlags ?? []),
      ...knockoutFlags,
      ...sanity.flags,
      ...(usedFairOdds ? ["POISSON_FAIR_ODDS"] : []),
    ];

    return {
      market,
      label: knockoutMarketLabel(
        jugaBetMarketLabel(market, resolved.home.name, resolved.away.name),
        knockoutEval
      ),
      odds,
      modelProbability,
      impliedProbability: implied,
      edge,
      valueMarginPercent: Number(valuePct.toFixed(2)),
      isValueBet: usedFairOdds
        ? false
        : isValueBet(modelProbability, odds, MIN_VALUE_MARGIN * 100),
      isSafePick:
        !mktCfg.disabled &&
        // Heuristic markets (corners, cards, team +1,5) stay out until 30+ settled validate them.
        !marketFamily(market).heuristic &&
        // First-half prices missed the ±3 pp bias limit out of sample (F10).
        !market.startsWith("ht_") &&
        !blockedByDerby &&
        !sanity.fail &&
        odds >= MIN_SELECTION_ODDS &&
        // Value only counts against a margin-free market price, never against our own estimate (F10).
        fair?.[market] != null &&
        isValueBet(modelProbability, odds, MIN_VALUE_MARGIN * 100) &&
        modelProbability >= minProb &&
        odds >= minOdds &&
        odds <= maxOdds,
      expectedGoals: xg,
      confidenceModifier: marketCtx?.confidenceModifier,
      contextFlags: [...new Set(marketFlags)],
      knockoutContext,
    };
  });

  return {
    expectedGoals: xg,
    markets,
    isDerby: derby,
    contextFlags: mergedFlags,
    contextNotes: mergedNotes,
  };
}

export { MARKET_LABELS };
