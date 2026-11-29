"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { grantWriteAccess, hasWriteAccess, writesConfigured } from "@/app/_server/access";
import { betKey, dataSource } from "@/app/_server/source";

export type UnlockResult = { ok: true } | { ok: false; error: string };

export async function unlockWrites(code: string): Promise<UnlockResult> {
  if (!writesConfigured()) return { ok: false, error: "La escritura no está configurada en este servidor." };
  if (typeof code === "string" && code.length <= 200 && (await grantWriteAccess(code))) return { ok: true };
  // shortcut: a fixed delay, not a rate limit. Fine for a long random passcode; add a limiter if it ever gets short.
  await new Promise((r) => setTimeout(r, 600));
  return { ok: false, error: "Código incorrecto." };
}

// Trust boundary: the browser sends the pick it saw. Everything is re-checked before touching Neon.
const BetInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  stakeCLP: z.number().int().positive().max(100_000_000),
  pick: z.object({
    matchId: z.string().min(1).max(64),
    matchLabel: z.string().min(1).max(200),
    leagueName: z.string().max(120),
    leagueId: z.string().max(16).optional(),
    kickoff: z.string().max(40),
    market: z.string().min(1).max(40),
    marketLabel: z.string().min(1).max(120),
    odds: z.number().gt(1).lt(1000),
    modelProbability: z.number().min(0).max(1),
  }),
});
export type BetInput = z.infer<typeof BetInput>;

/**
 * Same fixture + market being registered right now. recordBet's duplicate check is a read before the insert and the
 * table has no unique index, so two tabs submitting at once could both debit and both insert.
 * shortcut: per server instance only; across serverless instances it needs a unique index (a migration: ask first).
 */
const inFlight = new Set<string>();

export type RecordResult =
  | { ok: true; duplicate: boolean; bankroll: number }
  | { ok: false; error: string; locked?: true; bankroll?: number };

/**
 * Registers a single safe pick, v1-style: debit the stake first (refused if the bankroll is short),
 * then save the ticket. If saving fails, or the ticket already existed, the stake goes back.
 * Neon HTTP has no transactions, so this is manual compensation.
 */
export async function recordSafeBet(raw: BetInput): Promise<RecordResult> {
  if (!(await hasWriteAccess())) return { ok: false, locked: true, error: "Ingresa el código de escritura para registrar." };
  const parsed = BetInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Los datos de la apuesta no son válidos." };
  const { date, stakeCLP, pick } = parsed.data;
  const key = `${date}|${betKey(pick.matchId, pick.matchLabel, pick.market)}`;
  if (inFlight.has(key)) return { ok: false, error: "Esta apuesta ya se está registrando. Espera un momento." };
  inFlight.add(key);
  try {
    return await registerOnce(date, stakeCLP, pick);
  } finally {
    inFlight.delete(key);
  }
}

async function registerOnce(date: string, stakeCLP: number, pick: BetInput["pick"]): Promise<RecordResult> {
  const src = await dataSource();

  const debit = await src.debit(stakeCLP);
  if (!debit.ok) {
    return {
      ok: false,
      bankroll: debit.bankroll,
      error: debit.reason === "insufficient" ? "El bankroll no alcanza para ese stake." : "El stake no es válido.",
    };
  }

  let duplicate: boolean;
  try {
    ({ duplicate } = await src.record({
      date,
      mode: "Segura",
      strategyMode: "daily-safe",
      stakeCLP,
      totalOdds: pick.odds,
      payoutCLP: stakeCLP * pick.odds,
      legs: [pick],
    }));
  } catch (error) {
    console.error("[recordSafeBet]", error);
    const bankroll = await src.refund(stakeCLP).catch(() => undefined);
    return {
      ok: false,
      bankroll,
      error:
        bankroll === undefined
          ? "No se pudo registrar ni devolver el stake. Revisa el bankroll antes de reintentar."
          : "No se pudo registrar la apuesta. El stake volvió al bankroll.",
    };
  }

  // Outside the try: a refund that fails here must not be retried by the catch above (that would refund twice).
  const bankroll = duplicate ? await src.refund(stakeCLP).catch(() => undefined) : debit.bankroll;
  refresh(); // re-render the server components so the pick shows as registered
  return bankroll === undefined
    ? { ok: false, error: "La apuesta ya estaba registrada, pero no se pudo devolver el stake. Revisa el bankroll." }
    : { ok: true, duplicate, bankroll };
}
