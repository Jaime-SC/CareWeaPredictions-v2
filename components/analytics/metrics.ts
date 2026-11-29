/**
 * Pure stats over settled history, shared by /stats, /historial and scripts/verify-analytics.ts.
 * Same rules as lib/stats.computePerformanceMetrics: pending and void tickets stay out of yield and hit rate.
 */
import type { HistoryBet } from "@/lib/history-tracker";
import { READINESS_THRESHOLDS } from "@/lib/pro-metrics";

/** Below this many settled bets a yield is mostly noise (the backend's p-value needs n ≥ 30 too). */
export const MIN_SAMPLE = 30;
/** Where the backend's readiness gate starts trusting a yield. */
export const RELIABLE_SAMPLE = READINESS_THRESHOLDS.minSample;

/** What a ticket did to the bankroll. Pending tickets have not done anything yet. */
export const profit = (t: HistoryBet) => (t.status === "won" ? t.potentialReturn - t.stakeCLP : t.status === "lost" ? -t.stakeCLP : 0);

export type Summary = { settled: number; won: number; lost: number; staked: number; net: number; yield: number | null; hitRate: number | null };

export function summarize(tickets: HistoryBet[]): Summary {
  const decided = tickets.filter((t) => t.status === "won" || t.status === "lost");
  const won = decided.filter((t) => t.status === "won").length;
  const staked = decided.reduce((a, t) => a + t.stakeCLP, 0);
  const net = decided.reduce((a, t) => a + profit(t), 0);
  return {
    settled: decided.length,
    won,
    lost: decided.length - won,
    staked,
    net,
    yield: staked > 0 ? net / staked : null,
    hitRate: decided.length > 0 ? won / decided.length : null,
  };
}

/** Running P&L, one point per settled day, oldest first. */
export function pnlPoints(tickets: HistoryBet[]) {
  const byDay = new Map<string, number>();
  for (const t of [...tickets].filter((t) => t.status !== "pending").sort((a, b) => a.date.localeCompare(b.date))) byDay.set(t.date, (byDay.get(t.date) ?? 0) + profit(t));
  let running = 0;
  return [...byDay].map(([date, delta]) => ({ date, pnl: (running += delta) }));
}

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

export type MarketRow = MarketFamily & { n: number; won: number; hitRate: number; implied: number; yield: number | null };

/**
 * Per selection, not per ticket: a v1 combinada counts once in each of its markets. Its stake is split evenly
 * across its legs, as lib/bet-db.buildStatsSummary does for leagues, so the yields add up to the real money.
 */
export function byMarket(tickets: HistoryBet[]): MarketRow[] {
  const acc = new Map<string, MarketFamily & { n: number; won: number; implied: number; staked: number; net: number }>();
  for (const t of tickets) {
    const share = t.stakeCLP / Math.max(1, t.legs.length);
    for (const leg of t.legs) {
      if (leg.status !== "won" && leg.status !== "lost") continue;
      const fam = marketFamily(leg.market);
      const cur = acc.get(fam.key) ?? { ...fam, n: 0, won: 0, implied: 0, staked: 0, net: 0 };
      cur.n += 1;
      cur.implied += leg.odds > 0 ? 1 / leg.odds : 0;
      cur.staked += share;
      if (leg.status === "won") {
        cur.won += 1;
        cur.net += share * (leg.odds - 1);
      } else cur.net -= share;
      acc.set(fam.key, cur);
    }
  }
  return [...acc.values()]
    .map(({ staked, net, implied, ...r }) => ({ ...r, hitRate: r.won / r.n, implied: implied / r.n, yield: staked > 0 ? net / staked : null }))
    .sort((a, b) => b.n - a.n);
}

export const PERIODS = [
  { value: "7", label: "7 días", days: 7 },
  { value: "30", label: "30 días", days: 30 },
  { value: "90", label: "90 días", days: 90 },
  { value: "todo", label: "Todo", days: null },
] as const;
export type Period = (typeof PERIODS)[number];

/** Tickets whose civil date falls in the last `days` days up to `today` (YYYY-MM-DD, Chile). */
export function inPeriod(tickets: HistoryBet[], period: Period, today: string): HistoryBet[] {
  if (period.days === null) return tickets;
  const from = new Date(`${today}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - (period.days - 1));
  const start = from.toISOString().slice(0, 10);
  return tickets.filter((t) => t.date >= start && t.date <= today);
}
