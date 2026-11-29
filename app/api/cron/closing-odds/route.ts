import { NextRequest, NextResponse } from "next/server";
import { captureClosingOdds } from "@/lib/api-football";
import { errorMessage, jsonError } from "@/lib/api-response";
import { requireMutationAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

/** Matches that kick off within this window get their closing line now. The caller runs every 30 min. */
const WINDOW_MS = 40 * 60_000;

/**
 * GET/POST /api/cron/closing-odds — F7. Live odds (no cache) shortly before kickoff for fixtures with a
 * PENDING pick, written as Prediction.closingOdds (F5: closes were captured ~6 h early from cache).
 * Vercel Hobby only allows daily crons, so .github/workflows/closing-odds.yml calls this with the bearer.
 * Spends one API-Football /odds call per page per fixture in the window.
 */
async function handle(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;
  try {
    const now = Date.now();
    const rows = await prisma.prediction.findMany({
      where: { outcome: "PENDING", fixture: { matchDate: { gte: new Date(now), lte: new Date(now + WINDOW_MS) } } },
      select: { fixture: { select: { apiFixtureId: true } } },
    });
    const result = await captureClosingOdds(rows.map((r) => r.fixture.apiFixtureId));
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[api/cron/closing-odds]", error);
    return jsonError(errorMessage(error, "Error al capturar el cierre."));
  }
}

export const GET = handle;
export const POST = handle;
