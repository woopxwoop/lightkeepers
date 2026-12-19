/**
 * Server fetch for the newest Imaginarium Theater seasons.
 * Source: `genshin/data/theater-seasons.json` on the asset CDN, the pipeline's
 * `data/output/theater/latest.json`.
 */
import { LRUCache } from "#lib/server/cache.js";
import { CDN_FETCH_TIMEOUT_MS, fetchWithTimeout } from "#lib/cdn-fetch.js";
import type { TheaterSeason } from "#lib/types/theater.js";

const CDN_SEASONS =
  "https://api.lightkeepers.moe/genshin/data/theater-seasons.json";

const cache = new LRUCache<TheaterSeason[]>(1, 15 * 60 * 1000, {
  redisNamespace: "theater",
});

export async function fetchTheaterSeasons(): Promise<TheaterSeason[]> {
  // `fetchWithTimeout` stops its own timer at the headers; this one also
  // bounds the body, so a stalled download can't hold the cache fill open.
  const res = await fetchWithTimeout(CDN_SEASONS, {
    signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`theater CDN HTTP ${res.status}`);
  const seasons: unknown = await res.json();
  // Throwing keeps a malformed file out of the shared cache.
  if (!Array.isArray(seasons)) throw new Error("theater CDN sent no seasons");
  return seasons as TheaterSeason[];
}

export async function getTheaterSeasons(): Promise<TheaterSeason[]> {
  return cache.getOrSet("seasons", fetchTheaterSeasons);
}
