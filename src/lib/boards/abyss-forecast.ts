import type { AbyssForecast } from "#lib/types/abyss-forecast.js";

/**
 * The forecast to show now, or null. It covers only the gap between an Abyss
 * opening and its usage data arriving: one newer real version retires it.
 */
export function currentAbyssForecast(
  forecast: AbyssForecast | null,
  latestVersion: number,
  now: number,
): AbyssForecast | null {
  if (!forecast || forecast.teams.length === 0) return null;
  if (latestVersion !== forecast.afterVersion) return null;
  const opens = Date.parse(forecast.enemies.openTime ?? "");
  const closes = Date.parse(forecast.closeTime);
  // Missing or malformed dates compare false, so the forecast stays hidden.
  return now >= opens && now < closes ? forecast : null;
}
