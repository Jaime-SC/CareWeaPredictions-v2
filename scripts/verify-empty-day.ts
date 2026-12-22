/**
 * A day without fixtures reads as an empty day on the home screen; an API-Football outage still fails.
 * Offline: every request is stubbed and Neon is unreachable.
 * Usage: npx tsx scripts/verify-empty-day.ts
 */
import assert from "node:assert/strict";

const env = process.env as Record<string, string | undefined>;
env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:9/offline";
env.DIRECT_URL = env.DATABASE_URL;
env.FOOTBALL_API_KEY = "offline-verify";
env.CRON_SECRET = "verify-secret";
delete env.E2E_FIXTURES;

let apiStatus = 200;
let apiCalls = 0;
globalThis.fetch = async (input) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== "v3.football.api-sports.io") throw new Error("verify-empty-day: network blocked");
  apiCalls += 1;
  return Response.json({ errors: [], results: 0, response: [] }, { status: apiStatus });
};
// Neon is down on purpose: its handled warnings are noise here.
console.warn = console.error = () => {};

async function main() {
  const src = await (await import("../app/_server/source")).dataSource();
  assert.deepEqual(await src.picks({ date: "2026-12-24" }), { picks: [], matches: [] }, "no fixtures = empty day");
  assert.ok(apiCalls > 0, "the engine asked API-Football");
  apiStatus = 500;
  await assert.rejects(src.picks({ date: "2026-12-30" }), "an outage still reaches the error state");
  console.log("verify-empty-day: ok");
}

main().catch((e) => {
  console.log(e);
  process.exit(1);
});
