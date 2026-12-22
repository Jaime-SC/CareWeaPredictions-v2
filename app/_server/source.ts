import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { GET as predictGET } from "@/app/api/predict/route";
import { type AlgorithmHealthReport, buildAlgorithmHealthReport } from "@/lib/algorithm-health";
import { debitBankrollTotal, getOrCreateBankroll, refundBankrollTotal } from "@/lib/bankroll-db";
import { listSafeHistoryForDate, listTicketsAsHistory, recordBet, type RecordBetInput } from "@/lib/bet-db";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { type HistoryBet, parseFixtureId } from "@/lib/history-tracker";
import { FINISHED_STATUSES } from "@/lib/match-status";
import type { ReadinessReport } from "@/lib/pro-metrics";
import { buildReadinessReport } from "@/lib/readiness";
import type { TeamProfileSnapshot } from "@/lib/team-profile-shared";
import { searchTeamProfiles } from "@/lib/team-profiler";
import type { MatchPrediction, SafePickItem } from "@/lib/types";

export type SafePick = SafePickItem & { leagueId?: string };
export type DayMatch = { id: string; home: string; away: string; kickoff: string; odds: number | null };
export type PicksDay = { picks: SafePick[]; matches: DayMatch[] };
export type PicksQuery = { date: string; countries?: string; leagueIds?: string };
/** One finished match from the team's point of view. */
export type FormMatch = { id: number; date: string; opponent: string; home: boolean; goalsFor: number; goalsAgainst: number };
export type StatsData = { tickets: HistoryBet[]; bankroll: number };
export type HealthData = { health: AlgorithmHealthReport; readiness: ReadinessReport };
export type DebitResult = { ok: true; bankroll: number } | { ok: false; reason: "invalid" | "insufficient"; bankroll: number };

/** Same fixture + market = same bet. Tickets saved without an API id fall back to the match label. */
export const betKey = (matchId: string, matchLabel: string, market: string) => `${parseFixtureId(matchId) || matchLabel}:${market}`;

/** Everything the screens read from or write to Neon / API-Football goes through here. */
export type DataSource = {
  picks(query: PicksQuery): Promise<PicksDay>;
  history(): Promise<HistoryBet[]>;
  registeredOn(date: string): Promise<HistoryBet[]>;
  debit(amountCLP: number): Promise<DebitResult>;
  refund(amountCLP: number): Promise<number>;
  record(input: RecordBetInput): Promise<{ ticketId: string; duplicate: boolean }>;
  // F4 analytics: read-only.
  stats(): Promise<StatsData>;
  health(): Promise<HealthData>;
  teams(query: string): Promise<TeamProfileSnapshot[]>;
  form(teamName: string): Promise<FormMatch[]>;
};

/** "2 - 1" → [2, 1]; anything else is not a usable score. */
const parseScore = (s: string | null) => {
  const m = s?.match(/^\s*(\d+)\s*-\s*(\d+)\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

const neon: DataSource = {
  async picks({ date, countries, leagueIds }) {
    // The /api/predict handler, called in-process: same cache, scope and strategy as the HTTP route, no self-fetch.
    const params = new URLSearchParams({ safeOnly: "true", date });
    if (leagueIds) params.set("leagueIds", leagueIds);
    else if (countries) params.set("countries", countries);
    // predict is bearer-guarded (F7: it spends API-Football quota); this call runs on the server only.
    const headers = env.CRON_SECRET ? { authorization: `Bearer ${env.CRON_SECRET}` } : undefined;
    const res = await predictGET(new NextRequest(`http://localhost/api/predict?${params}`, { headers }));
    const body = (await res.json()) as { success?: boolean; error?: string; code?: string; safePicks?: SafePickItem[]; predictions?: MatchPrediction[] };
    // A day without fixtures is an empty day, not an outage.
    // shortcut: predict also answers EMPTY when the API-Football plan blocks every date; telling them apart needs a backend change.
    if (body.code === "EMPTY") return { picks: [], matches: [] };
    if (!res.ok || !body.success) throw new Error(body.error ?? `predict ${res.status}`);
    const predictions = body.predictions ?? [];
    const leagueOf = new Map(predictions.map((p) => [p.matchId, p.match.leagueId]));
    return {
      picks: (body.safePicks ?? []).map((pick) => ({ ...pick, leagueId: leagueOf.get(pick.matchId) })),
      matches: predictions.map((p) => ({
        id: p.matchId,
        home: p.match.home.name,
        away: p.match.away.name,
        kickoff: p.match.kickoff,
        odds: p.bestSafePick?.odds ?? null,
      })),
    };
  },
  history: listTicketsAsHistory,
  registeredOn: listSafeHistoryForDate,
  async debit(amount) {
    const res = await debitBankrollTotal(amount);
    return res.ok ? { ok: true, bankroll: res.settings.totalBankroll } : { ok: false, reason: res.reason, bankroll: res.settings.totalBankroll };
  },
  refund: async (amount) => (await refundBankrollTotal(amount)).totalBankroll,
  record: recordBet,
  // Same reads as GET /api/stats (tickets) and GET /api/bankroll; the summary's heavy trainingExport is skipped.
  async stats() {
    const [tickets, bankroll] = await Promise.all([listTicketsAsHistory(), getOrCreateBankroll()]);
    return { tickets, bankroll: bankroll.totalBankroll };
  },
  // GET /api/analytics/health?bankroll=<real bankroll>: drawdown as a share of the real bankroll.
  async health() {
    const { totalBankroll } = await getOrCreateBankroll();
    const [health, readiness] = await Promise.all([buildAlgorithmHealthReport(), buildReadinessReport(totalBankroll > 0 ? totalBankroll : undefined)]);
    return { health, readiness };
  },
  // GET /api/teams/profiles?q=&limit=300. shortcut: the lib returns [] when Neon fails, so a DB outage reads as "no matches"; surfacing it needs a backend change.
  teams: (query) => searchTeamProfiles(query, 300),
  /** Last five finished fixtures the system tracked (MatchFixture): the same history the profiles are built from. */
  async form(teamName) {
    const rows = await prisma.matchFixture.findMany({
      where: { OR: [{ homeTeam: teamName }, { awayTeam: teamName }], status: { in: [...FINISHED_STATUSES] }, finalScore: { not: null } },
      orderBy: { matchDate: "desc" },
      take: 5,
      select: { apiFixtureId: true, homeTeam: true, awayTeam: true, matchDate: true, finalScore: true },
    });
    return rows.flatMap((r) => {
      const score = parseScore(r.finalScore);
      if (!score) return [];
      const home = r.homeTeam === teamName;
      return [{ id: r.apiFixtureId, date: r.matchDate.toISOString(), opponent: home ? r.awayTeam : r.homeTeam, home, goalsFor: score[home ? 0 : 1], goalsAgainst: score[home ? 1 : 0] }];
    });
  },
};

/**
 * Playwright runs the server with E2E_FIXTURES=1 and picks a scenario per test with a cookie, so no
 * test reaches Neon or API-Football. Server-side reads can't be intercepted from the browser.
 * Never active in a deployable build: production only allows it in the local E2E_BUILD (inlined by
 * next.config.ts, built into .next-e2e), and never on Vercel.
 */
export async function dataSource(): Promise<DataSource> {
  const fixturesBuild = process.env.NODE_ENV !== "production" || process.env.E2E_BUILD === "1";
  if (fixturesBuild && process.env.E2E_FIXTURES === "1" && !process.env.VERCEL) {
    const { fixtureSource } = await import("@/e2e/data");
    return fixtureSource((await cookies()).get("e2e-scenario")?.value);
  }
  return neon;
}
