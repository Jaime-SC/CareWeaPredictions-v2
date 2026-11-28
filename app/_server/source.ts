import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { GET as predictGET } from "@/app/api/predict/route";
import { debitBankrollTotal, refundBankrollTotal } from "@/lib/bankroll-db";
import { listSafeHistoryForDate, listTicketsAsHistory, recordBet, type RecordBetInput } from "@/lib/bet-db";
import { type HistoryBet, parseFixtureId } from "@/lib/history-tracker";
import type { MatchPrediction, SafePickItem } from "@/lib/types";

export type SafePick = SafePickItem & { leagueId?: string };
export type DayMatch = { id: string; home: string; away: string; kickoff: string; odds: number | null };
export type PicksDay = { picks: SafePick[]; matches: DayMatch[] };
export type PicksQuery = { date: string; countries?: string; leagueIds?: string };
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
};

const neon: DataSource = {
  async picks({ date, countries, leagueIds }) {
    // The /api/predict handler, called in-process: same cache, scope and strategy as the HTTP route, no self-fetch.
    const params = new URLSearchParams({ safeOnly: "true", date });
    if (leagueIds) params.set("leagueIds", leagueIds);
    else if (countries) params.set("countries", countries);
    const res = await predictGET(new NextRequest(`http://localhost/api/predict?${params}`));
    const body = (await res.json()) as { success?: boolean; error?: string; safePicks?: SafePickItem[]; predictions?: MatchPrediction[] };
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
};

/**
 * Playwright runs `next dev` with E2E_FIXTURES=1 and picks a scenario per test with a cookie, so no
 * test reaches Neon or API-Football. Server-side reads can't be intercepted from the browser.
 * Never active in a production build.
 */
export async function dataSource(): Promise<DataSource> {
  if (process.env.E2E_FIXTURES === "1" && process.env.NODE_ENV !== "production") {
    const { fixtureSource } = await import("@/e2e/data");
    return fixtureSource((await cookies()).get("e2e-scenario")?.value);
  }
  return neon;
}
