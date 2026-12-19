/**
 * Server fetch for the newest Imaginarium Theater seasons.
 * Source: `genshin/data/theater-seasons.json` on the asset CDN, the pipeline's
 * `data/output/theater/latest.json`.
 */
import { LRUCache } from "#lib/server/cache.js";
import { fetchWithTimeout } from "#lib/cdn-fetch.js";
import type { TheaterSeason } from "#lib/types/theater.js";

const CDN_SEASONS =
  "https://api.lightkeepers.moe/genshin/data/theater-seasons.json";

const cache = new LRUCache<TheaterSeason[]>(1, 15 * 60 * 1000, {
  redisNamespace: "theater",
});

async function fetchTheaterSeasons(): Promise<TheaterSeason[]> {
  const res = await fetchWithTimeout(CDN_SEASONS);
  if (!res.ok) throw new Error(`theater CDN HTTP ${res.status}`);
  return (await res.json()) as TheaterSeason[];
}

export async function getTheaterSeasons(): Promise<TheaterSeason[]> {
  return cache.getOrSet("seasons", fetchTheaterSeasons);
}
