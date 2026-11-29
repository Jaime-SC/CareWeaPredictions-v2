/**
 * F7: AccumulatorTicket.singleKey (unique index) closes the two-instance race on registering the same single.
 * Offline: the database URL is unreachable and the Prisma delegates are stubbed, so nothing is written anywhere.
 */
import assert from "node:assert/strict";

const env = process.env as Record<string, string | undefined>;
env.DATABASE_URL = "postgresql://offline:offline@127.0.0.1:9/offline";
env.DIRECT_URL = env.DATABASE_URL;
env.FOOTBALL_API_KEY = "offline-verify";

async function main() {
  const { Prisma } = await import("@prisma/client");
  const { prisma } = await import("../lib/db");
  const { recordBet, singleTicketKey } = await import("../lib/bet-db");

  const leg = {
    matchId: "1234567",
    matchLabel: "Alpha FC vs Beta United",
    leagueName: "Premier League",
    kickoff: "2026-12-01T18:00:00.000Z",
    market: "over_1_5" as const,
    marketLabel: "+1.5 Goles",
    odds: 1.4,
    modelProbability: 0.7,
  };

  // Same rule as findExistingIndividualTicketId: API fixture + market, date only for label-only legs.
  assert.equal(singleTicketKey(leg, "2026-12-01"), "1234567:over_1_5");
  assert.equal(singleTicketKey(leg, "2026-12-02"), "1234567:over_1_5");
  assert.equal(singleTicketKey({ ...leg, matchId: "x" }, "2026-12-01"), "2026-12-01|Alpha FC|Beta United:over_1_5");

  // Race: the read finds nothing, then the insert hits the unique index because another instance won.
  const created: unknown[] = [];
  const stub = (obj: object, methods: Record<string, unknown>) => Object.assign(obj, methods);
  stub(prisma.prediction, { findFirst: async () => null, deleteMany: async () => ({ count: 0 }) });
  stub(prisma.accumulatorTicket, {
    findMany: async () => [],
    create: async (args: { data: { singleKey: string | null } }) => {
      created.push(args.data);
      throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`singleKey`)", {
        code: "P2002",
        clientVersion: Prisma.prismaVersion.client,
      });
    },
    findUnique: async (args: { where: { singleKey: string } }) =>
      args.where.singleKey === "1234567:over_1_5" ? { id: "winner" } : null,
  });

  const input = { date: "2026-12-01", mode: "Segura" as const, strategyMode: "daily-safe" as const, stakeCLP: 1000, totalOdds: 1.4, payoutCLP: 1400, legs: [leg] };
  assert.deepEqual(await recordBet(input), { ticketId: "winner", duplicate: true });
  assert.equal((created[0] as { singleKey: string }).singleKey, "1234567:over_1_5");

  // A combinada carries no key: two of them never collide on the index.
  await recordBet({ ...input, mode: "Diversion", strategyMode: "daily-fun", legs: [leg, { ...leg, matchId: "7654321" }] }).catch(() => {});
  assert.equal((created[1] as { singleKey: string | null }).singleKey, null);

  console.log("verify-ticket-key: ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
