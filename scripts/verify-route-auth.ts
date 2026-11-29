/**
 * Every API route that writes to Neon or spends API-Football quota answers 401 without the
 * CRON_SECRET bearer in production (lib/auth.requireMutationAuth). F6 found five that didn't,
 * one of them PATCH /api/stats/summary { action: "clear" }, which deletes every ticket.
 * Offline: the database URL is unreachable before anything is imported, so a missing guard fails
 * on the 401 check instead of writing anywhere.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const env = process.env as Record<string, string | undefined>;
env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:9/offline";
env.DIRECT_URL = env.DATABASE_URL;
env.FOOTBALL_API_KEY = "offline-verify";
env.NODE_ENV = "production";
env.CRON_SECRET = "verify-secret";
// No request leaves this script: an unguarded handler would reach API-Football, whose own 401
// (fake key) looks like ours. Any fetch fails the run.
const leaked: string[] = [];
globalThis.fetch = async (input) => {
  leaked.push(String(input instanceof Request ? input.url : input));
  throw new Error("verify-route-auth: network blocked");
};

async function main() {
  const { NextRequest } = await import("next/server");
  const req = (method: string, body?: unknown, auth?: string) =>
    new NextRequest("http://localhost/api", { method, body: body ? JSON.stringify(body) : undefined, headers: auth ? { authorization: auth } : {} });

  type Handler = (r: InstanceType<typeof NextRequest>) => Promise<Response>;
  const guarded: [string, Handler, unknown?][] = [
    ["PATCH /api/stats/summary", (await import("../app/api/stats/summary/route")).PATCH, { action: "clear" }],
    ["PATCH /api/stats", (await import("../app/api/stats/route")).PATCH, { action: "clear" }],
    ["POST /api/bets/sync-outcomes", (await import("../app/api/bets/sync-outcomes/route")).POST, { bets: [] }],
    ["POST /api/teams/profiles", (await import("../app/api/teams/profiles/route")).POST],
    ["PATCH /api/teams/profiles", (await import("../app/api/teams/profiles/route")).PATCH, { teamId: 1 }],
    ["POST /api/settle", (await import("../app/api/settle/route")).POST],
    ["GET /api/settle", (await import("../app/api/settle/route")).GET],
    ["POST /api/model/calibrate", (await import("../app/api/model/calibrate/route")).POST, {}],
    // F7: public reads that spend API-Football quota.
    ["GET /api/predict", (await import("../app/api/predict/route")).GET],
    ["POST /api/predict", (await import("../app/api/predict/route")).POST, {}],
    ["GET /api/parlay", (await import("../app/api/parlay/route")).GET],
    ["POST /api/parlay", (await import("../app/api/parlay/route")).POST, {}],
    ["GET /api/matches", (await import("../app/api/matches/route")).GET],
    ["POST /api/results", (await import("../app/api/results/route")).POST, { fixtureIds: [1] }],
    ["GET /api/cron/closing-odds", (await import("../app/api/cron/closing-odds/route")).GET],
    ["GET /api/cron/warm-predict", (await import("../app/api/cron/warm-predict/route")).GET],
  ];
  for (const [name, handler, body] of guarded) {
    const method = name.split(" ")[0];
    assert.equal((await handler(req(method, body))).status, 401, `${name} without a bearer`);
    assert.equal((await handler(req(method, body, "Bearer wrong"))).status, 401, `${name} with a wrong bearer`);
  }
  assert.deepEqual(leaked, [], "a guarded handler made a network call");
  // Inicio calls predict in-process (app/_server/source.ts): that call must carry the same bearer.
  const source = readFileSync(resolve(process.cwd(), "app/_server/source.ts"), "utf8");
  assert.match(source, /authorization: `Bearer \$\{env\.CRON_SECRET\}`/, "source.ts sends the bearer to predict");
  console.log(`verify-route-auth: ok (${guarded.length} handlers)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
