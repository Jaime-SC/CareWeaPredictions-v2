/**
 * components/analytics/metrics.ts: what /stats and /historial compute from settled tickets.
 * Pending and void stay out; a combinada's stake is split across its legs; periods cut on civil dates.
 */
import assert from "node:assert/strict";
import { clpCompact, signedPct } from "../components/format";
import { byMarket, inPeriod, marketFamily, PERIODS, pnlPoints, summarize } from "../components/analytics/metrics";
import type { HistoryBet, HistoryBetLeg } from "../lib/history-tracker";

const leg = (market: string, odds: number, status: HistoryBetLeg["status"]): HistoryBetLeg =>
  ({ matchId: "m", matchLabel: "A vs B", leagueName: "L", kickoff: "", market, marketLabel: market, odds, status }) as HistoryBetLeg;
const ticket = (date: string, stakeCLP: number, legs: HistoryBetLeg[], status: HistoryBet["status"]): HistoryBet =>
  ({ id: date + status, date, stakeCLP, legs, status, totalOdds: legs.reduce((a, l) => a * l.odds, 1), potentialReturn: stakeCLP * legs.reduce((a, l) => a * l.odds, 1) }) as HistoryBet;

const tickets = [
  ticket("2026-11-28", 1000, [leg("home", 2, "pending")], "pending"),
  ticket("2026-11-27", 1000, [leg("home", 2, "won")], "won"), // +1000
  ticket("2026-11-26", 1000, [leg("1x", 1.5, "lost")], "lost"), // −1000
  ticket("2026-11-26", 1000, [leg("over_2_5", 1.8, "void")], "void"),
  ticket("2026-10-01", 2000, [leg("home", 1.5, "won"), leg("corners_over_8_5", 2, "won")], "won"), // +4000
];

const s = summarize(tickets);
assert.equal(s.settled, 3, "won + lost only");
assert.equal(s.net, 4000);
assert.equal(s.staked, 4000);
assert.equal(s.yield, 1);
assert.equal(s.hitRate, 2 / 3);
assert.equal(summarize([]).yield, null, "no stake, no yield");

const m = Object.fromEntries(byMarket(tickets).map((r) => [r.key, r]));
// 1X2: the 1000 single (+1000) plus half of the combinada's 2000 at 1,5 (+500) on 2000 staked.
assert.equal(m["1x2"].n, 2);
assert.equal(m["1x2"].yield, 1500 / 2000);
assert.equal(m.corners.heuristic, true);
assert.equal(m.corners.yield, 1, "half the combinada's stake at odds 2");
assert.equal(m.double.yield, -1);
assert.equal(m.goals, undefined, "a void leg is not a settled selection");

assert.equal(marketFamily("ht_over_0_5").key, "ht_goals");
assert.equal(marketFamily("home_over_1_5").heuristic, true);
assert.equal(marketFamily("over_1_5").key, "goals");
assert.equal(marketFamily("cards_btts").key, "cards", "cards before btts");

const week = PERIODS.find((p) => p.value === "7")!;
assert.deepEqual(
  inPeriod(tickets, week, "2026-11-28").map((t) => t.date),
  ["2026-11-28", "2026-11-27", "2026-11-26", "2026-11-26"],
);
assert.deepEqual(pnlPoints(tickets), [
  { date: "2026-10-01", pnl: 4000 },
  { date: "2026-11-26", pnl: 3000 },
  { date: "2026-11-27", pnl: 4000 },
]);

// One case per axis (ICU es mixes "K" and "k") and a true minus sign everywhere.
assert.deepEqual([5000, 20000, 17250, -5000, 1_500_000, 0].map((v) => clpCompact(v).replace(/\s/g, " ")), ["$5 K", "$20 K", "$17,3 K", "−$5 K", "$1,5 M", "$0"]);
assert.deepEqual([0.11, -0.026, 0, -0.00001].map(signedPct.format), ["+11%", "−2,6%", "0%", "0%"]);

console.log("verify-analytics: ok");
