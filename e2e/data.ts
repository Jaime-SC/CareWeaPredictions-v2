/**
 * Fixture data shared by the Playwright specs (browser side) and the server-side fixture source
 * that `next dev` uses when E2E_FIXTURES=1 (app/_server/source.ts). Pure data: no Playwright import.
 */
import type { DataSource, FormMatch, HealthData, PicksDay, SafePick } from "@/app/_server/source";
import { LEAGUE_IDS_BY_COUNTRY } from "@/config/allowed-leagues";
import type { AlgorithmHealthReport, BiasBucket } from "@/lib/algorithm-health";
import type { HistoryBet, HistoryBetLeg } from "@/lib/history-tracker";
import { buildReadinessMetrics, type ClvLeg } from "@/lib/pro-metrics";
import type { TeamProfileSnapshot } from "@/lib/team-profile-shared";
import type { MarketType } from "@/lib/types";
import { chileDateOffset } from "@/lib/utils";

export const BANKROLL = 512_350;
export const WRITE_PASSCODE = "e2e-passcode-not-a-secret";

/** Scenario names, set per test with the `e2e-scenario` cookie. */
export type Scenario = "ok" | "empty" | "error" | "duplicate" | "record-error" | "insufficient" | "registered" | "thin" | "slow" | "slow-record";

function pick(matchId: string, home: string, away: string, leagueName: string, leagueId: number, time: string, market: MarketType, marketLabel: string, odds: number, modelProbability: number, contextFlags?: string[]): SafePick {
  return {
    matchId,
    matchLabel: `${home} vs ${away}`,
    leagueName,
    leagueId: String(leagueId),
    kickoff: time,
    market,
    marketLabel,
    odds,
    modelProbability,
    impliedProbability: 1 / odds,
    edge: modelProbability - 1 / odds,
    contextFlags,
  };
}

/** Sorted by model probability, as /api/predict sorts them: the first one is the pick of the day. */
export function picksFor(date: string): SafePick[] {
  const at = (hhmm: string) => `${date}T${hhmm}:00-03:00`;
  return [
    pick("live-9001", "Colo-Colo", "Cobresal", "Primera División Chile", 265, at("20:30"), "1x", "Colo-Colo o empate", 1.22, 0.91),
    pick("live-9002", "Arsenal", "Fulham", "Premier League", 39, at("12:00"), "home", "Gana Arsenal", 1.3, 0.88),
    pick("live-9003", "Real Madrid", "Getafe", "La Liga", 140, at("17:00"), "1x", "Real Madrid o empate", 1.12, 0.87),
    pick("live-9004", "Huachipato", "Everton", "Primera División Chile", 265, at("18:00"), "under_3_5", "Menos de 3,5 goles", 1.2, 0.86, ["POISSON_FAIR_ODDS"]),
  ];
}

function day(date: string, query: { countries?: string; leagueIds?: string }): PicksDay {
  const ids = query.leagueIds
    ? query.leagueIds.split(",")
    : query.countries
      ? query.countries.split(",").flatMap((c) => (LEAGUE_IDS_BY_COUNTRY[c] ?? []).map(String))
      : null;
  const picks = picksFor(date).filter((p) => !ids || ids.includes(p.leagueId ?? ""));
  return {
    picks,
    matches: picks.map((p) => {
      const [home, away] = p.matchLabel.split(" vs ");
      return { id: p.matchId, home, away, kickoff: p.kickoff, odds: p.odds };
    }),
  };
}

function leg(matchLabel: string, market: MarketType, marketLabel: string, odds: number, status: HistoryBetLeg["status"], finalScore: string | null, kickoff: string, id: number, modelProbability = 0.88): HistoryBetLeg {
  return { fixtureId: id, matchId: `live-${id}`, matchLabel, leagueName: "Primera División Chile", kickoff, market, marketLabel, odds, modelProbability, status, finalScore, statusShort: finalScore ? "FT" : "NS" };
}

function ticket(id: string, date: string, stakeCLP: number, legs: HistoryBetLeg[], status: HistoryBet["status"]): HistoryBet {
  const totalOdds = legs.reduce((acc, l) => acc * l.odds, 1);
  return {
    id,
    date,
    mode: "Segura",
    timeframe: legs.length > 1 ? "Combinada" : "Individual",
    strategyMode: "daily-safe",
    stakeCLP,
    totalOdds,
    potentialReturn: stakeCLP * totalOdds,
    legs,
    status,
    createdAt: `${date}T12:00:00.000Z`,
    settledAt: status === "pending" ? undefined : `${date}T23:00:00.000Z`,
  };
}

/** One of each state, across three days, plus one v1 combinada. */
export const HISTORY: HistoryBet[] = [
  ticket("t-pending", "2026-11-28", 5000, [leg("Colo-Colo vs Cobresal", "1x", "Colo-Colo o empate", 1.22, "pending", null, "2026-11-28T20:30:00-03:00", 9001)], "pending"),
  ticket("t-won", "2026-11-27", 5000, [leg("Palestino vs Ñublense", "home", "Gana Palestino", 1.4, "won", "2 - 0", "2026-11-27T18:00:00-03:00", 8001)], "won"),
  ticket("t-lost", "2026-11-27", 4000, [leg("Everton vs Iquique", "over_1_5", "Más de 1,5 goles", 1.3, "lost", "0 - 0", "2026-11-27T20:00:00-03:00", 8002)], "lost"),
  ticket("t-void", "2026-11-26", 3000, [leg("Unión vs Audax", "1x", "Unión o empate", 1.25, "void", null, "2026-11-26T19:00:00-03:00", 7001)], "void"),
  ticket(
    "t-combinada",
    "2026-11-25",
    2000,
    [
      leg("Cobreloa vs La Serena", "home", "Gana Cobreloa", 1.5, "won", "3 - 1", "2026-11-25T17:00:00-03:00", 6001),
      leg("Copiapó vs Limache", "under_3_5", "Menos de 3,5 goles", 1.3, "won", "1 - 1", "2026-11-25T19:00:00-03:00", 6002),
    ],
    "won",
  ),
];

const MARKETS: [MarketType, string][] = [
  ["1x", "Local o empate"],
  ["1x", "Local o empate"],
  ["1x", "Local o empate"],
  ["1x", "Local o empate"],
  ["home", "Gana local"],
  ["home", "Gana local"],
  ["home", "Gana local"],
  ["over_1_5", "Más de 1,5 goles"],
  ["corners_over_8_5", "Más de 8,5 córners"],
  ["cards_over_3_5", "Más de 3,5 tarjetas"],
];

/**
 * 120 singles over the last ~90 days, newest first, relative to today so the period filter has something to cut.
 * Deterministic: 1X2 and doble oportunidad pass 30 settled selections, the secondary markets stay at 12.
 */
export function richHistory(today = chileDateOffset(0)): HistoryBet[] {
  return Array.from({ length: 120 }, (_, i) => {
    const date = chileDateOffset(-Math.floor(i * 0.75), today);
    const [market, label] = MARKETS[i % 10];
    const odds = 1.3 + (i % 5) * 0.05;
    const status = i === 0 ? "pending" : (i * 37) % 100 < 72 ? "won" : "lost";
    const l = leg(`Local ${i} vs Visita ${i}`, market, label, odds, status, status === "pending" ? null : "1 - 0", `${date}T20:00:00-03:00`, 5000 + i, 0.76);
    return ticket(`t-rich-${i}`, date, 5000, [l], status);
  });
}

/** Same shape as lib/algorithm-health buckets (thin under 8 settled, ±8 pp calibration gap). */
function healthOf(tickets: HistoryBet[]): AlgorithmHealthReport {
  const legs = tickets.flatMap((t) => t.legs).filter((l) => l.status === "won" || l.status === "lost");
  const byMarket: BiasBucket[] = [...Map.groupBy(legs, (l) => l.market)].map(([key, ls]) => {
    const won = ls.filter((l) => l.status === "won").length;
    const winRate = won / ls.length;
    const avgModelProb = ls.reduce((a, l) => a + (l.modelProbability ?? 0), 0) / ls.length;
    const avgImpliedProb = ls.reduce((a, l) => a + 1 / l.odds, 0) / ls.length;
    const gap = avgModelProb - winRate;
    return {
      key,
      label: ls[0].marketLabel,
      total: ls.length,
      won,
      lost: ls.length - won,
      voided: 0,
      winRate,
      avgModelProb,
      avgImpliedProb,
      avgEdge: avgModelProb - avgImpliedProb,
      calibrationGap: gap,
      health: ls.length < 8 ? "thin" : gap >= 0.08 ? "overconfident" : gap <= -0.08 ? "underconfident" : "healthy",
    };
  });
  const won = legs.filter((l) => l.status === "won").length;
  const avg = legs.length ? legs.reduce((a, l) => a + (l.modelProbability ?? 0), 0) / legs.length : 0;
  return {
    evaluatedLegs: legs.length,
    overallWinRate: legs.length ? won / legs.length : 0,
    overallAvgModelProb: avg,
    overallCalibrationGap: legs.length ? avg - won / legs.length : 0,
    byMarket: byMarket.sort((a, b) => b.total - a.total),
    byLeague: [],
    generatedAt: "2026-11-28T12:00:00.000Z",
  };
}

/** Readiness the way lib/readiness builds it, from fixture tickets plus `clv` closing-line comparisons (3 in 5 beaten). */
function healthData(tickets: HistoryBet[], clv: number): HealthData {
  const settled = tickets
    .flatMap((t) => (t.status === "won" || t.status === "lost" ? [{ stake: t.stakeCLP, payout: t.potentialReturn, status: t.status }] : []))
    .reverse();
  const kickoff = Date.parse("2026-11-20T20:00:00Z");
  const clvLegs: ClvLeg[] = Array.from({ length: clv }, (_, i) => ({
    takenOdds: 1.5,
    closingOdds: i % 5 < 3 ? 1.4 : 1.6,
    createdAtMs: kickoff - 6 * 3600_000,
    closingOddsAtMs: kickoff - 3600_000,
    kickoffMs: kickoff,
  }));
  const readiness = { ...buildReadinessMetrics({ tickets: settled, clvLegs, initialBankroll: BANKROLL }), generatedAt: "2026-11-28T12:00:00.000Z" };
  return { health: healthOf(tickets), readiness };
}

function team(teamId: number, teamName: string, leagueName: string, total: number, over: Partial<TeamProfileSnapshot> = {}): TeamProfileSnapshot {
  return {
    teamId,
    teamName,
    leagueName,
    country: "Chile",
    totalMatchesAnalyzed: total,
    homeMatchesCount: Math.ceil(total / 2),
    awayMatchesCount: Math.floor(total / 2),
    avgGoalsScoredHome: 1.9,
    avgGoalsConcededHome: 0.8,
    avgGoalsScoredAway: 1.1,
    avgGoalsConcededAway: 1.4,
    over15GoalsRate: 0.74,
    over15GoalsRateHome: 0.8,
    over15GoalsRateAway: 0.67,
    over25GoalsRate: 0.48,
    cleanSheetRate: 0.31,
    cleanSheetRateHome: 0.42,
    cleanSheetRateAway: 0.2,
    keyAbsencesCount: 0,
    avgCornersFor: 5.6,
    avgCornersAgainst: 4.1,
    avgCardsFor: 2.2,
    avgCardsAgainst: 2.6,
    ...over,
  };
}

/** Sorted like searchTeamProfiles: most analysed first. */
export const TEAMS: TeamProfileSnapshot[] = [
  team(2323, "Colo-Colo", "Primera División Chile", 24, { primaryLeagueId: 265 }),
  team(541, "Real Madrid", "La Liga", 22, { primaryLeagueId: 140, country: "España", avgGoalsScoredHome: 2.4, avgCornersFor: null, avgCardsFor: null }),
  team(2326, "Cobresal", "Primera División Chile", 3, { avgGoalsScoredHome: 1, avgGoalsConcededHome: 1.5 }),
];

/** Newest first: G 2-0, E 1-1, P 0-1, G 3-1, G 1-0. */
export const COLO_FORM: FormMatch[] = [
  { id: 9101, date: "2026-11-22T20:00:00.000Z", opponent: "Palestino", home: true, goalsFor: 2, goalsAgainst: 0 },
  { id: 9102, date: "2026-11-15T20:00:00.000Z", opponent: "Everton", home: false, goalsFor: 1, goalsAgainst: 1 },
  { id: 9103, date: "2026-11-08T20:00:00.000Z", opponent: "U. Católica", home: false, goalsFor: 0, goalsAgainst: 1 },
  { id: 9104, date: "2026-11-01T20:00:00.000Z", opponent: "Cobresal", home: true, goalsFor: 3, goalsAgainst: 1 },
  { id: 9105, date: "2026-10-25T20:00:00.000Z", opponent: "Ñublense", home: true, goalsFor: 1, goalsAgainst: 0 },
];

export function fixtureSource(raw: string | undefined): DataSource {
  const scenario = (raw ?? "ok") as Scenario;
  const fail = () => {
    throw new Error(`e2e scenario: ${scenario}`);
  };
  return {
    picks: async ({ date, ...query }) => {
      if (scenario === "slow") await new Promise((r) => setTimeout(r, 20_000)); // the day's first, uncached run
      return scenario === "error" ? fail() : scenario === "empty" ? { picks: [], matches: [] } : day(date, query);
    },
    history: async () => (scenario === "error" ? fail() : scenario === "empty" ? [] : HISTORY),
    registeredOn: async (date) =>
      scenario === "registered" ? [ticket("t-today", date, 5000, [leg("Colo-Colo vs Cobresal", "1x", "Colo-Colo o empate", 1.22, "pending", null, `${date}T20:30:00-03:00`, 9001)], "pending")] : [],
    debit: async (amount) => (scenario === "insufficient" ? { ok: false, reason: "insufficient", bankroll: BANKROLL } : { ok: true, bankroll: BANKROLL - amount }),
    refund: async () => BANKROLL,
    record: async () => {
      if (scenario === "slow-record") await new Promise((r) => setTimeout(r, 2000)); // holds the in-flight window open
      return scenario === "record-error" ? fail() : { ticketId: "t-e2e", duplicate: scenario === "duplicate" };
    },
    stats: async () =>
      scenario === "error" ? fail() : { tickets: scenario === "empty" ? [] : scenario === "thin" ? HISTORY : richHistory(), bankroll: BANKROLL },
    health: async () =>
      scenario === "error" ? fail() : scenario === "empty" ? healthData([], 0) : scenario === "thin" ? healthData(HISTORY, 4) : healthData(richHistory(), 40),
    teams: async (q) =>
      scenario === "error" ? fail() : scenario === "empty" ? [] : TEAMS.filter((t) => t.teamName.toLowerCase().includes(q.trim().toLowerCase())),
    form: async (name) => (scenario === "error" ? fail() : name === "Colo-Colo" ? COLO_FORM : []),
  };
}
