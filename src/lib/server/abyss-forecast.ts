/**
 * Predicted Abyss teams from the asset CDN, read by `/api/static` (whose cache
 * also covers this). Optional: any failure is logged and leaves the real board.
 */
import { abyssForecastUrl } from "#lib/asset-urls.js";
import {
  isAbyssForecastUsable,
  parseAbyssForecast,
} from "#lib/boards/abyss-forecast.js";
import { fetchCdn, isMissing } from "#lib/server/cdn-file.js";
import type { AbyssForecast } from "#lib/types/abyss-forecast.js";

/** Short, because the measured boards wait for this on a cold cache. */
const FORECAST_TIMEOUT_MS = 3_000;

export async function loadAbyssForecast(
  latestVersion: number,
  timeoutMs = FORECAST_TIMEOUT_MS,
): Promise<AbyssForecast | null> {
  try {
    const res = await fetchCdn(abyssForecastUrl(), timeoutMs);
    if (isMissing(res)) return null;
    if (!res.ok) throw new Error(`abyss-forecast CDN HTTP ${res.status}`);
    const forecast = parseAbyssForecast(await res.json());
    if (!forecast) throw new Error("abyss-forecast file is malformed");
    return isAbyssForecastUsable(forecast, latestVersion, Date.now())
      ? forecast
      : null;
  } catch (err) {
    console.error("loadAbyssForecast:", err);
    return null;
  }
}
