/**
 * Today's pick only ranks matches still to play.
 * Usage: npx tsx scripts/verify-upcoming-picks.ts
 */
import { hasNotKickedOff } from "../lib/match-status";

const now = Date.parse("2026-12-05T18:00:00Z");
const cases: Array<[string, string | null, boolean]> = [
  ["morning match, already played", "2026-12-05T12:00:00Z", false],
  ["kicked off one minute ago", "2026-12-05T17:59:00Z", false],
  ["evening match, still to play", "2026-12-05T22:00:00Z", true],
  ["tomorrow", "2026-12-06T15:00:00Z", true],
  ["no kickoff", null, false],
  ["unparseable kickoff", "not-a-date", false],
];

let failed = 0;
for (const [why, kickoff, expected] of cases) {
  const got = hasNotKickedOff(kickoff, now);
  if (got !== expected) {
    failed += 1;
    console.error(`✗ ${why}: expected ${expected}, got ${got}`);
  }
}

// Dropping a played match keeps the rest in the model's order: the best remaining one becomes the pick.
const ranked = [
  { id: "played", kickoff: "2026-12-05T12:00:00Z", p: 0.91 },
  { id: "evening", kickoff: "2026-12-05T22:00:00Z", p: 0.9 },
  { id: "late", kickoff: "2026-12-05T23:30:00Z", p: 0.88 },
];
const pick = ranked.filter((m) => hasNotKickedOff(m.kickoff, now))[0]?.id;
if (pick !== "evening") {
  failed += 1;
  console.error(`✗ pick after dropping played match: expected evening, got ${pick}`);
}

if (failed > 0) process.exit(1);
console.log(`verify-upcoming-picks: ${cases.length + 1} cases passed`);
