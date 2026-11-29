import type { SafePick } from "@/app/_server/source";

/** Expected return at these odds: model × odds − 1. At or below 0 the model sees no value. */
export const expectedValue = (p: SafePick) => p.modelProbability * p.odds - 1;

/** No bookmaker board: the backend priced it from its own Poisson, so the "value" is the model against itself. */
export const fairOdds = (p: SafePick) => p.contextFlags?.includes("POISSON_FAIR_ODDS") ?? false;
