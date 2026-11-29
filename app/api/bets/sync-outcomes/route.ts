import { NextRequest, NextResponse } from "next/server";
import { syncOutcomesFromHistory } from "@/lib/bet-db";
import { errorMessage, jsonError } from "@/lib/api-response";
import { requireMutationAuth } from "@/lib/auth";
import type { HistoryBet } from "@/lib/history-tracker";

/**
 * POST /api/bets/sync-outcomes
 * Push client-evaluated leg/ticket outcomes into SQLite after API-Football checks.
 */
// F6: was open, and it writes ticket outcomes sent by the caller.
export async function POST(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const bets = (body?.bets ?? []) as HistoryBet[];
    if (!Array.isArray(bets)) {
      return jsonError("bets[] requerido", 400);
    }

    const updated = await syncOutcomesFromHistory(bets);
    return NextResponse.json({ success: true, updated });
  } catch (error) {
    console.error("[api/bets/sync-outcomes]", error);
    return jsonError(errorMessage(error, "Error al sincronizar outcomes."));
  }
}
