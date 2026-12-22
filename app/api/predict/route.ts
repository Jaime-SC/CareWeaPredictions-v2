import { NextRequest, NextResponse } from "next/server";
import {
  fetchUpcomingMatches,
  toErrorResponse,
} from "@/lib/api-football";
import {
  buildCacheKey,
  getCachedPayload,
  ttlMinutesForFixtureDate,
  upsertCachedPayload,
} from "@/lib/api-cache";
import {
  getStrategyPreset,
  isFunStrategy,
  resolveStrategyMode,
} from "@/lib/parlay-defaults";
import { PRESET_SAFE_MIN_PROBABILITY } from "@/config/builder-modes";
import { recordShadowPicks } from "@/lib/bet-db";
import { hasNotKickedOff } from "@/lib/match-status";
import { enrichMatchesFromLocalData } from "@/lib/fixture-context";
import { enrichMatchesFromExternalSources } from "@/lib/sources/enrich";
import { buildMatchPredictions, filterMatchesByPredictionScope } from "@/lib/parlay-generator";
import { hydrateModelWeightsFromDb } from "@/lib/model-weights";
import { applyPredictionContexts } from "@/lib/prediction-context";
import {
  scopeCacheKey,
  scopeFromBody,
  scopeFromRequestParams,
} from "@/lib/prediction-scope";
import {
  syncAutomatedTeamProfileFlags,
  warmTeamProfileCache,
  warmTeamProfilesForMatches,
} from "@/lib/team-profiler";
import { warmTimesfmForecastsForMatches } from "@/lib/timesfm-forecast";
import type { MatchPrediction, SafePickItem } from "@/lib/types";
import { chileDateString } from "@/lib/utils";
import { requireMutationAuth } from "@/lib/auth";

/** PIT warm: TeamProfile snapshots + TimesFM + H2H via applyPredictionContexts. */
async function withExternalEnrichment(
  matches: Awaited<ReturnType<typeof enrichMatchesFromLocalData>>
) {
  await syncAutomatedTeamProfileFlags(matches);
  await warmTeamProfileCache(
    matches.flatMap((m) => [m.home.id, m.away.id])
  );
  const enriched = await enrichMatchesFromExternalSources(matches);
  await warmTeamProfileCache(
    enriched.flatMap((m) => [m.home.id, m.away.id])
  );
  await warmTeamProfilesForMatches(enriched);
  await warmTimesfmForecastsForMatches(enriched);
  // Batch resolvePredictionContext (profiles + H2H strictly before kickoff)
  return applyPredictionContexts(enriched);
}

function isValidDate(value: string | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

type PredictSuccessBody = {
  success: true;
  source: string;
  date: string;
  minProb: number;
  count: number;
  safePickCount: number;
  daysFetched: number | null;
  poolMode: string | null;
  predictions: MatchPrediction[];
  safePicks: SafePickItem[];
  cached?: boolean;
};

/**
 * Optional: &refresh=1 to bypass the computed-payload cache.
 */
export async function GET(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;
  try {
  await hydrateModelWeightsFromDb();
  const { searchParams } = new URL(request.url);
  const matchId = searchParams.get("matchId");
  const safeOnly = searchParams.get("safeOnly") === "true";
  const dateParam = searchParams.get("date");
  const date = isValidDate(dateParam) ? dateParam : chileDateString();
  const minProbRaw = Number(searchParams.get("minProb"));
  const minProb =
    Number.isFinite(minProbRaw) && minProbRaw > 0 ? minProbRaw : PRESET_SAFE_MIN_PROBABILITY;
  const poolParam = searchParams.get("pool");
  const strategyMode = resolveStrategyMode(
    searchParams.get("strategyMode") ?? "daily-safe"
  );
  const scope = scopeFromRequestParams({
    expandLeagues: searchParams.get("expandLeagues"),
    expand: searchParams.get("expand"),
    countries: searchParams.get("countries"),
    selectedCountries: searchParams.get("selectedCountries"),
    leagueIds: searchParams.get("leagueIds"),
    selectedLeagueIds: searchParams.get("selectedLeagueIds"),
  });
  // Selective filters or expand → treat as expanded pool for cache labeling
  const poolMode =
    scope.expandLeagues ||
    (scope.selectedCountries?.length ?? 0) > 0 ||
    (scope.selectedLeagueIds?.length ?? 0) > 0 ||
    poolParam === "expanded" ||
    isFunStrategy(strategyMode)
      ? "expanded"
      : "core";
  const forceRefresh = searchParams.get("refresh") === "1";
  const cacheKey = buildCacheKey("predict", {
    date,
    pool: poolMode,
    scope: scopeCacheKey(scope),
    strategy: strategyMode,
    safe: safeOnly ? "1" : "0",
    minProb,
    matchId: matchId || undefined,
  });

  if (!forceRefresh) {
    const hit = await getCachedPayload<PredictSuccessBody>(cacheKey);
    if (hit?.success && Array.isArray(hit.predictions)) {
      if (matchId) return NextResponse.json({ ...hit, cached: true });
      // A cached day can hold matches that kicked off since: they leave the ranking, the rest keeps its order.
      const predictions = hit.predictions.filter((p) => hasNotKickedOff(p.match.kickoff));
      const safePicks = (hit.safePicks ?? []).filter((p) => hasNotKickedOff(p.kickoff));
      return NextResponse.json({
        ...hit,
        predictions,
        safePicks,
        count: predictions.length,
        safePickCount: safePicks.length,
        cached: true,
      });
    }
  }

  const { matches: rawMatches, source, daysFetched, poolMode: resolvedPool } =
      await fetchUpcomingMatches({
        date,
        poolMode,
        expandIfFewerThan: 8,
      });
    // Only matches still to play compete for the day's pick; a single-match lookup keeps its match.
    const candidates = matchId ? rawMatches : rawMatches.filter((m) => hasNotKickedOff(m.kickoff));
    const matches = filterMatchesByPredictionScope(
      await withExternalEnrichment(
        await enrichMatchesFromLocalData(candidates)
      ),
      scope
    );

    const preset = getStrategyPreset(strategyMode);
    let predictions = buildMatchPredictions(matches, {
      minSafeProbability: minProb,
      minSafeOdds: preset.minOdds,
      maxSafeOdds: preset.maxOdds,
      safeMarketsOnly: true,
    });

    if (matchId) {
      predictions = predictions.filter((p) => p.matchId === matchId);
    }

    if (safeOnly) {
      predictions = predictions.filter((p) => p.bestSafePick !== null);
    }

    const safePicks = predictions
      .flatMap((p) =>
        p.markets
          .filter(
            (m) => m.isSafePick && m.modelProbability >= minProb
          )
          .map((m) => ({
            matchId: p.matchId,
            matchLabel: `${p.match.home.name} vs ${p.match.away.name}`,
            leagueName: p.match.leagueName,
            kickoff: p.match.kickoff,
            expectedGoals: p.expectedGoals,
            market: m.market,
            marketLabel: m.label,
            label: m.label,
            odds: m.odds,
            modelProbability: m.modelProbability,
            impliedProbability: m.impliedProbability,
            edge: m.edge,
            isValueBet: m.isValueBet,
            valueMarginPercent: m.valueMarginPercent,
            isSafePick: m.isSafePick,
            contextFlags: m.contextFlags ?? p.contextFlags,
            contextNotes: p.contextNotes,
            confidenceModifier: m.confidenceModifier,
            referee: p.match.referee ?? null,
            venue: p.match.venue ?? null,
            knockoutContext: m.knockoutContext ?? p.knockoutContext,
          }))
      )
      .sort((a, b) => b.modelProbability - a.modelProbability);

    const body: PredictSuccessBody = {
      success: true,
      source,
      date,
      minProb,
      count: predictions.length,
      safePickCount: safePicks.length,
      daysFetched: daysFetched ?? null,
      poolMode: resolvedPool ?? null,
      predictions,
      safePicks,
    };

    await upsertCachedPayload(
      cacheKey,
      "predict",
      body,
      ttlMinutesForFixtureDate(date)
    );

    // Every fresh compute logs its safe picks for model stats; a failure here must not cost the user the picks.
    if (safeOnly && safePicks.length > 0) {
      const leagueOf = new Map(predictions.map((p) => [p.matchId, p.match.leagueId]));
      await recordShadowPicks(
        safePicks.map((p) => ({
          matchId: p.matchId,
          matchLabel: p.matchLabel,
          leagueName: p.leagueName,
          leagueId: leagueOf.get(p.matchId) != null ? String(leagueOf.get(p.matchId)) : undefined,
          kickoff: p.kickoff,
          market: p.market,
          marketLabel: p.marketLabel,
          odds: p.odds,
          modelProbability: p.modelProbability,
        }))
      ).catch((err) => console.error("[api/predict] shadow picks", err));
    }

    return NextResponse.json(body);
  } catch (error) {
    const { body, status } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  const denied = requireMutationAuth(request);
  if (denied) return denied;
  try {
    await hydrateModelWeightsFromDb();
    const body = await request.json().catch(() => ({}));
    const matchIds: string[] | undefined = body.matchIds;
    const date =
      typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : chileDateString();
    const minProb =
      typeof body.minProb === "number" && body.minProb > 0
        ? body.minProb
        : PRESET_SAFE_MIN_PROBABILITY;
    const scope = scopeFromBody(body as Record<string, unknown>);

    const { matches: rawMatches, source } = await fetchUpcomingMatches({
      date,
    });
    const candidates = matchIds ? rawMatches : rawMatches.filter((m) => hasNotKickedOff(m.kickoff));
    const matches = filterMatchesByPredictionScope(
      await withExternalEnrichment(
        await enrichMatchesFromLocalData(candidates)
      ),
      scope
    );
    const filtered = matchIds
      ? matches.filter((m) => matchIds.includes(m.id))
      : matches;

    const predictions = buildMatchPredictions(filtered, {
      minSafeProbability: minProb,
      safeMarketsOnly: true,
    });

    return NextResponse.json({
      success: true,
      source,
      date,
      predictions,
    });
  } catch (error) {
    const { body, status } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
