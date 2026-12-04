/**
 * F8: settling credits the bankroll once per ticket, even when settled twice; manual movements leave a row each.
 * Writes tickets and the bankroll, so it refuses to run against the Neon in .env / .env.local (production).
 * Usage: npx tsx --env-file=.env.branch.local scripts/verify-settlement-credit.ts   (a Neon branch made by Jaime)
 */
import { readFileSync } from "node:fs";
import { getOrCreateBankroll, putBankroll, recordBankrollMovement, transitionTicket } from "../lib/bankroll-db";
import { syncOutcomesFromHistory } from "../lib/bet-db";
import type { HistoryBet } from "../lib/history-tracker";
import { prisma } from "../lib/db";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const host = (url: string) => new URL(url).hostname.replace("-pooler", "");
const prodHosts = [".env", ".env.local"].flatMap((file) => {
  try {
    const m = readFileSync(file, "utf8").match(/^DATABASE_URL="?([^"\r\n]+)/m);
    return m ? [host(m[1])] : [];
  } catch {
    return [];
  }
});
const target = host(process.env.DATABASE_URL ?? "postgresql://missing");
if (prodHosts.length === 0 || prodHosts.includes(target)) {
  console.error(`verify-settlement-credit: ${target} is production (or .env is missing). Use a Neon branch.`);
  process.exit(1);
}

async function main() {
  const original = await getOrCreateBankroll();
  const ids: string[] = [];
  const movementIds: string[] = [];
  const ticket = async (stakeCLP: number) => {
    const t = await prisma.accumulatorTicket.create({
      data: { date: "2099-01-01", mode: "Segura", stakeCLP, totalOdds: 2.5, payoutCLP: stakeCLP * 2.5 },
    });
    ids.push(t.id);
    return t.id;
  };
  const total = async () => (await getOrCreateBankroll()).totalBankroll;

  try {
    await putBankroll({ ...original, totalBankroll: 1000 });

    const a = await ticket(100);
    assert(await transitionTicket(a, "PENDING", "WON", { totalOdds: 2.5, payoutCLP: 250 }), "first settle applied");
    assert((await total()) === 1250, `WON credits payout, got ${await total()}`);
    assert(!(await transitionTicket(a, "PENDING", "WON", { totalOdds: 2.5, payoutCLP: 250 })), "second settle is a no-op");
    assert((await total()) === 1250, `double settle credited twice, got ${await total()}`);

    // The sync-outcomes path, twice: the second call finds nothing to change.
    const won = { id: a, status: "lost", legs: [] } as unknown as HistoryBet;
    await syncOutcomesFromHistory([won]);
    await syncOutcomesFromHistory([won]);
    assert((await total()) === 1000, `WON → LOST takes the payout back once, got ${await total()}`);

    assert(await transitionTicket(a, "LOST", "VOID"), "LOST → VOID applied");
    assert((await total()) === 1100, `VOID returns the stake, got ${await total()}`);

    const free = await ticket(0);
    assert(await transitionTicket(free, "PENDING", "WON"), "zero-stake settle applied");
    assert((await total()) === 1100, `zero-stake ticket moved the bankroll, got ${await total()}`);

    // Manual movements: each one moves the balance and leaves its row, in one statement.
    const dep = await recordBankrollMovement("DEPOSIT", 500, "verify deposit");
    assert(dep.ok && dep.settings.totalBankroll === 1600, "deposit adds");
    const wd = await recordBankrollMovement("WITHDRAWAL", 5000, "verify overdraw");
    assert(!wd.ok && (await total()) === 1600, "overdraw refused, balance kept");
    const fix = await recordBankrollMovement("CORRECTION", -100, "verify correction");
    assert(fix.ok && fix.settings.totalBankroll === 1500, "correction applies its sign");
    const rows = await prisma.bankrollMovement.findMany({ where: { reason: { startsWith: "verify " } } });
    movementIds.push(...rows.map((r) => r.id));
    assert(rows.length === 2, `one row per applied movement, got ${rows.length}`);
    assert(rows.some((r) => r.amountCLP === -100 && r.balanceAfter === 1500), "row carries the signed amount and balance");

    console.log("verify-settlement-credit: ok");
  } finally {
    // One by one: Prisma wraps deleteMany in a transaction, which Neon HTTP rejects.
    for (const id of ids) await prisma.accumulatorTicket.delete({ where: { id } });
    for (const id of movementIds) await prisma.bankrollMovement.delete({ where: { id } });
    await putBankroll(original);
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
