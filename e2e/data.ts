/**
 * Fixture data shared by the Playwright specs (browser side) and the server-side fixture source
 * that `next dev` uses when E2E_FIXTURES=1 (app/_server/source.ts). Pure data: no Playwright import.
 */
import type { DataSource, PicksDay, SafePick } from "@/app/_server/source";
import { LEAGUE_IDS_BY_COUNTRY } from "@/config/allowed-leagues";
import type { HistoryBet, HistoryBetLeg } from "@/lib/history-tracker";
import type { MarketType } from "@/lib/types";

export const BANKROLL = 512_350;
export const WRITE_PASSCODE = "e2e-passcode-not-a-secret";

/** Scenario names, set per test with the `e2e-scenario` cookie. */
export type Scenario = "ok" | "empty" | "error" | "duplicate" | "record-error" | "insufficient" | "registered";

function pick(matchId: string, home: string, away: string, leagueName: string, leagueId: number, time: string, market: MarketType, marketLabel: string, odds: number, modelProbability: number): SafePick {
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
  };
}

/** Sorted by model probability, as /api/predict sorts them: the first one is the pick of the day. */
export function picksFor(date: string): SafePick[] {
  const at = (hhmm: string) => `${date}T${hhmm}:00-03:00`;
  return [
    pick("live-9001", "Colo-Colo", "Cobresal", "Primera División Chile", 265, at("20:30"), "1x", "Colo-Colo o empate", 1.22, 0.91),
    pick("live-9002", "Arsenal", "Fulham", "Premier League", 39, at("12:00"), "home", "Gana Arsenal", 1.3, 0.88),
    pick("live-9003", "Real Madrid", "Getafe", "La Liga", 140, at("17:00"), "1x", "Real Madrid o empate", 1.12, 0.87),
    pick("live-9004", "Huachipato", "Everton", "Primera División Chile", 265, at("18:00"), "under_3_5", "Menos de 3,5 goles", 1.2, 0.86),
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

function leg(matchLabel: string, market: MarketType, marketLabel: string, odds: number, status: HistoryBetLeg["status"], finalScore: string | null, kickoff: string, id: number): HistoryBetLeg {
  return { fixtureId: id, matchId: `live-${id}`, matchLabel, leagueName: "Primera División Chile", kickoff, market, marketLabel, odds, modelProbability: 0.88, status, finalScore, statusShort: finalScore ? "FT" : "NS" };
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

export function fixtureSource(raw: string | undefined): DataSource {
  const scenario = (raw ?? "ok") as Scenario;
  const fail = () => {
    throw new Error(`e2e scenario: ${scenario}`);
  };
  return {
    picks: async ({ date, ...query }) => (scenario === "error" ? fail() : scenario === "empty" ? { picks: [], matches: [] } : day(date, query)),
    history: async () => (scenario === "error" ? fail() : scenario === "empty" ? [] : HISTORY),
    registeredOn: async (date) =>
      scenario === "registered" ? [ticket("t-today", date, 5000, [leg("Colo-Colo vs Cobresal", "1x", "Colo-Colo o empate", 1.22, "pending", null, `${date}T20:30:00-03:00`, 9001)], "pending")] : [],
    debit: async (amount) => (scenario === "insufficient" ? { ok: false, reason: "insufficient", bankroll: BANKROLL } : { ok: true, bankroll: BANKROLL - amount }),
    refund: async () => BANKROLL,
    record: async () => (scenario === "record-error" ? fail() : { ticketId: "t-e2e", duplicate: scenario === "duplicate" }),
  };
}
