/**
 * Predicted Abyss teams from the asset CDN, read by `/api/static` (whose cache
 * also covers this). Optional: any failure is logged and leaves the real board.
 */
import { abyssForecastUrl } from "#lib/asset-urls.js";
import { currentAbyssForecast } from "#lib/boards/abyss-forecast.js";
import { fetchWithTimeout } from "#lib/cdn-fetch.js";
import type { AbyssForecast } from "#lib/types/abyss-forecast.js";

export async function loadAbyssForecast(
  latestVersion: number,
): Promise<AbyssForecast | null> {
  try {
    const res = await fetchWithTimeout(abyssForecastUrl());
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error(`abyss-forecast CDN HTTP ${res.status}`);
    const forecast = (await res.json()) as AbyssForecast;
    return currentAbyssForecast(forecast, latestVersion, Date.now());
  } catch (err) {
    console.error("loadAbyssForecast:", err);
    return null;
  }
}
