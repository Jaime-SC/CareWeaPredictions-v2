/**
 * Post-hoc calibration of the model probability + the metrics that justify it.
 * Pure (no Prisma): imported by lib/poisson.ts, the UI and offline scripts.
 */

export type MarketFamily = { key: string; label: string; heuristic: boolean };

/** Corners, cards and team +1,5 come from lib/secondary-markets.ts: a heuristic, not the Poisson model. */
export function marketFamily(market: string): MarketFamily {
  const m = market.toLowerCase();
  if (m.startsWith("corners_")) return { key: "corners", label: "Córners", heuristic: true };
  if (m.startsWith("cards_")) return { key: "cards", label: "Tarjetas", heuristic: true };
  if (m === "home_over_1_5" || m === "away_over_1_5") return { key: "team_goals", label: "Goles de un equipo +1,5", heuristic: true };
  if (m === "home" || m === "draw" || m === "away") return { key: "1x2", label: "1X2", heuristic: false };
  if (m === "1x" || m === "x2" || m === "12") return { key: "double", label: "Doble oportunidad", heuristic: false };
  if (m.startsWith("dnb_")) return { key: "dnb", label: "Empate no apuesta", heuristic: false };
  if (m.startsWith("btts")) return { key: "btts", label: "Ambos marcan", heuristic: false };
  if (m === "home_scores" || m === "away_scores") return { key: "scores", label: "Marca un equipo", heuristic: false };
  if (m.startsWith("ht_")) return { key: "ht_goals", label: "Goles 1.er tiempo", heuristic: false }; // Poisson on the half-time total (lib/phase2-markets.ts)
  if (m.startsWith("over_") || m.startsWith("under_")) return { key: "goals", label: "Goles (más/menos)", heuristic: false };
  return { key: m, label: market, heuristic: false };
}

// ── Metrics ────────────────────────────────────────────────────────────────

export type SettledPick = { market: string; p: number; odds: number; won: boolean; kickoffMs: number };

const EPS = 1e-6;
const clampP = (p: number) => Math.min(1 - EPS, Math.max(EPS, p));
export const logit = (p: number) => Math.log(clampP(p) / (1 - clampP(p)));
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Picks priced with Poisson fair odds (no bookmaker line): odds = max(1.05, 1/p), see poisson.fairDecimalOdds(p, 1). */
export function isFairOddsPick(pick: { p: number; odds: number }): boolean {
  const fair = Math.max(1.05, 1 / Math.min(0.97, Math.max(0.05, pick.p)));
  return Math.abs(pick.odds - fair) < 0.01;
}

/** 95 % Wilson score interval for a hit rate. */
export function wilsonInterval(wins: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const ph = wins / n;
  const den = 1 + (z * z) / n;
  const mid = (ph + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((ph * (1 - ph)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

export function probabilityBin(p: number): string {
  if (p < 0.8) return "< 80 %";
  if (p < 0.85) return "80–85 %";
  if (p < 0.9) return "85–90 %";
  if (p < 0.93) return "90–93 %";
  if (p < 0.96) return "93–96 %";
  return "≥ 96 %";
}

export function summarize(picks: SettledPick[]) {
  const n = picks.length;
  let wins = 0, sumP = 0, sumImplied = 0, brier = 0, logLoss = 0;
  for (const k of picks) {
    const y = k.won ? 1 : 0;
    wins += y;
    sumP += k.p;
    sumImplied += k.odds > 1 ? 1 / k.odds : k.p;
    brier += (k.p - y) ** 2;
    logLoss -= y * Math.log(clampP(k.p)) + (1 - y) * Math.log(1 - clampP(k.p));
  }
  const d = Math.max(1, n);
  return {
    n,
    wins,
    meanP: sumP / d,
    meanImplied: sumImplied / d,
    hitRate: wins / d,
    /** Mean predicted minus hit rate, in percentage points (+ = optimistic). */
    biasPp: ((sumP - wins) / d) * 100,
    brier: brier / d,
    logLoss: logLoss / d,
  };
}

// ── Calibration: temperature per market family (logit p × b), shrunk toward the global b ──
// Temperature, not an offset: the fit only sees picks (raw p ≥ 0.8), and b·logit p stays continuous and
// complement-coherent (p and 1 − p shrink toward 0.5 alike), so a 9 % draw is pulled up, not down.

export type CalibrationFit = { global: number; groups: Record<string, number> };

/** Pseudo-count: a family with n settled picks keeps n/(n+K) of its own temperature. */
export const SHRINK_K = 30;

/** Max-likelihood b for σ(b·logit p): solves Σ (σ(b·z) − y)·z = 0 (bisection on b ∈ (0, 3)). */
export function fitTemperature(picks: Array<{ p: number; won: boolean }>): number {
  if (picks.length === 0) return 1;
  const z = picks.map((k) => logit(k.p));
  const y = picks.map((k) => (k.won ? 1 : 0));
  const grad = (b: number) => z.reduce((a, zi, i) => a + (sigmoid(b * zi) - y[i]) * zi, 0);
  let lo = 1e-3, hi = 3;
  if (grad(lo) > 0) return lo; // even ~0.5 everywhere is too confident
  if (grad(hi) < 0) return hi;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (grad(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function fitCalibration(picks: SettledPick[]): CalibrationFit {
  const global = fitTemperature(picks);
  const byGroup = new Map<string, SettledPick[]>();
  for (const k of picks) {
    const g = marketFamily(k.market).key;
    byGroup.set(g, [...(byGroup.get(g) ?? []), k]);
  }
  const groups: Record<string, number> = {};
  for (const [g, list] of byGroup) {
    const n = list.length;
    groups[g] = (n * fitTemperature(list) + SHRINK_K * global) / (n + SHRINK_K);
  }
  return { global, groups };
}

/**
 * Fitted 2026-11-29: `npx tsx scripts/analyze-calibration.ts --from=2026-09-07` (257 settled real-odds picks,
 * kickoff 2026-09-07…2026-10-31, the MODEL_PROB_CEILING 0.92 regime). Out-of-sample it ties or beats the implied
 * probability on log-loss (docs/PLAN.md, F5). Temperatures compose: Prediction.modelProbability is stored calibrated
 * from F5 on, so a refit on those rows gives a residual b to MULTIPLY into these.
 */
export const MODEL_CALIBRATION: CalibrationFit = {
  global: 0.244,
  groups: {
    goals: 0.309,
    ht_goals: 0.356,
    double: 0.113,
    btts: 0.136,
    "1x2": 0.262,
    team_goals: 0.25,
    corners: 0.221,
  },
};

// shortcut: fitted on picks only (raw ≥ 0.8), so longshots are extrapolated toward 0.5 and can look like value;
// only safe picks (raw floor ≥ 0.8) reach the UI. Refit with all markets if non-pick markets are ever shown.
export const applyTemperature = (p: number, b: number) => sigmoid(b * logit(p));

export function calibratedProbability(
  p: number,
  market: string,
  fit: CalibrationFit = MODEL_CALIBRATION
): number {
  if (!Number.isFinite(p)) return p;
  return applyTemperature(p, fit.groups[marketFamily(market).key] ?? fit.global);
}
