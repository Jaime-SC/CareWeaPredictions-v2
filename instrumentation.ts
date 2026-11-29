export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Fixture runs (Playwright, Lighthouse) must not reach any database, not even to purge a cache.
  if (process.env.E2E_FIXTURES === "1") return;
  await import("./lib/env");
  const {
    purgeStaleOddsAndFixtureCache,
    purgePlanLimitNegativeCache,
  } = await import("./lib/api-cache");
  await purgeStaleOddsAndFixtureCache();
  await purgePlanLimitNegativeCache();
}
