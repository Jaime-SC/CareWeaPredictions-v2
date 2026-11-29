/**
 * Every API route that writes to Neon or spends API-Football quota answers 401 without the
 * CRON_SECRET bearer in production (lib/auth.requireMutationAuth). F6 found five that didn't,
 * one of them PATCH /api/stats/summary { action: "clear" }, which deletes every ticket.
 * Offline: the database URL is unreachable before anything is imported, so a missing guard fails
 * on the 401 check instead of writing anywhere.
 */
import assert from "node:assert/strict";

const env = process.env as Record<string, string | undefined>;
env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:9/offline";
env.DIRECT_URL = env.DATABASE_URL;
env.FOOTBALL_API_KEY = "offline-verify";
env.NODE_ENV = "production";
env.CRON_SECRET = "verify-secret";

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
  ];
  for (const [name, handler, body] of guarded) {
    const method = name.split(" ")[0];
    assert.equal((await handler(req(method, body))).status, 401, `${name} without a bearer`);
    assert.equal((await handler(req(method, body, "Bearer wrong"))).status, 401, `${name} with a wrong bearer`);
  }
  console.log(`verify-route-auth: ok (${guarded.length} handlers)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
