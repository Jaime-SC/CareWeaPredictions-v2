/**
 * Client-side bet history cache (optimistic UI only).
 * Source of truth: Neon via /api/bets/record and Prisma bet-db.
 */
import type { MarketType, StrategyMode } from "./types";
import { tryGetJugaBetLabel } from "./jugabet-labels";

export type BetMode = "Segura" | "Diversion";
export type BetTimeframe = "Individual" | "Combinada" | "Diaria" | "Semanal";
export type BetStatus = "pending" | "won" | "lost" | "void";
export type LegStatus = "pending" | "won" | "lost" | "void";

export interface HistoryBetLeg {
  fixtureId: number;
  matchId: string;
  matchLabel: string;
  homeTeam?: string;
  awayTeam?: string;
  leagueName: string;
  kickoff: string;
  market: MarketType;
  marketLabel: string;
  odds: number;
  modelProbability?: number;
  /** Per-leg outcome from API evaluation */
  status: LegStatus;
  homeGoals?: number | null;
  awayGoals?: number | null;
  /** e.g. "2 - 0" when score known */
  finalScore?: string | null;
  /** API-Football status.short: FT, 1H, HT, NS, … */
  statusShort?: string | null;
  /** Live minute when status is in-play */
  elapsed?: number | null;
  checkedAt?: string;
}

export interface HistoryBet {
  id: string;
  date: string;
  mode: BetMode;
  timeframe: BetTimeframe;
  strategyMode: StrategyMode;
  stakeCLP: number;
  totalOdds: number;
  potentialReturn: number;
  legs: HistoryBetLeg[];
  status: BetStatus;
  createdAt: string;
  settledAt?: string;
  lastCheckedAt?: string;
}

export interface HistorySummary {
  netProfit: number;
  totalStaked: number;
  totalReturned: number;
  /** Σ(payout − stake) for WON only */
  totalWonProfit: number;
  /** Σ(stake) for LOST only */
  totalLost: number;
  roi: number;
  /** Hit rate of completed tickets (won / won+lost) */
  winRate: number;
  /** Correct legs / evaluated legs (excludes pending & void) */
  legAccuracy: number;
  legsWon: number;
  legsEvaluated: number;
  totalBets: number;
  won: number;
  lost: number;
  pending: number;
  voided: number;
  completed: number;
  /** Settled tickets in modo Segura / daily-safe */
  safeWon: number;
  safeLost: number;
  /** Settled tickets in modo Diversión / combinada lotería */
  lotteryWon: number;
  lotteryLost: number;
}

export interface BreakdownItem {
  key: string;
  label: string;
  won: number;
  lost: number;
  total: number;
  winRate: number;
}

export interface BankrollPoint {
  date: string;
  bankroll: number;
  profit: number;
}

export function modeFromStrategy(strategyMode: StrategyMode): BetMode {
  return strategyMode.includes("fun") || strategyMode.includes("monopoly")
    ? "Diversion"
    : "Segura";
}

/** Extract API-Football fixture id from `live-{id}` match ids. */
export function parseFixtureId(matchId: string): number {
  const live = matchId.match(/^live-(\d+)$/i);
  if (live) return Number(live[1]);
  if (/^\d+$/.test(matchId)) return Number(matchId);
  return 0;
}

/** Parse "Home vs Away" labels into team names. */
export function splitMatchLabel(label: string): {
  homeTeam: string;
  awayTeam: string;
} {
  const parts = label.split(/\s+vs\.?\s+/i);
  if (parts.length >= 2) {
    return { homeTeam: parts[0].trim(), awayTeam: parts.slice(1).join(" vs ").trim() };
  }
  return { homeTeam: label, awayTeam: "" };
}

export interface SinglePickInput {
  matchId: string;
  matchLabel: string;
  leagueName: string;
  kickoff: string;
  market: MarketType;
  marketLabel: string;
  odds: number;
  modelProbability?: number;
}

const SPANISH_MARKET_LABELS: Record<string, string> = {
  home: "Resultado → Local",
  draw: "Resultado → Empate",
  away: "Resultado → Visitante",
  "1x": "Doble oportunidad → Gana o empata Local",
  x2: "Doble oportunidad → Gana o empata Visitante",
  "12": "Doble oportunidad → Gana Local o Visitante",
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

/** Translate leftover English bookmaker jargon so the Mercado column stays Spanish. */
function toSpanishMarketLabel(raw: string): string {
  let s = raw.trim();
  if (!s) return s;

  const plusGoals = s.match(/^\+(\d+(?:\.\d+)?)\s*goles?$/i);
  if (plusGoals) return `Más de ${plusGoals[1]} goles`;

  const replacements: Array<[RegExp, string]> = [
    [/\bboth teams to score\b/gi, "Ambos marcan"],
    [/\bboth teams score\b/gi, "Ambos marcan"],
    [/\bdraw no bet\b/gi, "Apuesta sin empate"],
    [/\bdouble chance\b/gi, "Doble oportunidad"],
    [/\bmatch winner\b/gi, "Ganador del partido"],
    [/\bhome win\b/gi, "Local gana"],
    [/\baway win\b/gi, "Visitante gana"],
    [/\bhome scores\b/gi, "Local marca gol"],
    [/\baway scores\b/gi, "Visitante marca gol"],
    [/\bover\s+/gi, "Más de "],
    [/\bunder\s+/gi, "Menos de "],
    [/\bgoals\b/gi, "goles"],
    [/\bgoal\b/gi, "gol"],
  ];

  for (const [pattern, replacement] of replacements) {
    s = s.replace(pattern, replacement);
  }

  return s.replace(/\s+/g, " ").trim();
}

export function marketGroupLabel(market: MarketType | string, label?: string): string {
  const key = String(market ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  if (key && SPANISH_MARKET_LABELS[key]) return SPANISH_MARKET_LABELS[key];
  const juga = tryGetJugaBetLabel(key, {
    homeTeam: "Local",
    awayTeam: "Visitante",
  });
  if (juga) return juga;

  const fromLabel = label?.trim();
  if (fromLabel) return toSpanishMarketLabel(fromLabel);

  if (key) return toSpanishMarketLabel(key.replace(/_/g, " "));
  return "Mercado";
}
