import { NextRequest, NextResponse } from "next/server";
import { GET as predictGET } from "@/app/api/predict/route";
import { requireMutationAuth } from "@/lib/auth";
import { chileDateOffset } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const revalidate = 0;
/** The first compute of a day takes ~4 min (F4); 300 s is the Vercel Hobby ceiling. */
export const maxDuration = 300;

/**
 * GET/POST /api/cron/warm-predict — F7, not scheduled until approved. Computes tomorrow's unfiltered safe picks
 * (the same key Inicio reads), so the 720-min future-date cache serves the morning without a cold compute.
 * Spends the same API-Football quota as one Inicio compute.
 */
async function handle(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;
  const date = chileDateOffset(1);
  const headers = request.headers.get("authorization");
  const res = await predictGET(
    new NextRequest(`http://localhost/api/predict?safeOnly=true&date=${date}`, {
      headers: headers ? { authorization: headers } : undefined,
    })
  );
  const body = (await res.json()) as { success?: boolean; error?: string; safePickCount?: number; count?: number; cached?: boolean };
  return NextResponse.json(
    { success: res.ok && body.success === true, date, matches: body.count, safePicks: body.safePickCount, cached: body.cached, error: body.error },
    { status: res.ok ? 200 : res.status }
  );
}

export const GET = handle;
export const POST = handle;
