/** The tier list, cached. The same for every player. */
import { serverDb } from "#lib/server/supabaseServer.js";
import { LRUCache } from "#lib/server/cache.js";
import { loadCharacters } from "#lib/server/characters.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import {
  computeTierList,
  usageRowsFromView,
  type TierListPayload,
} from "#lib/boards/tierlist.js";

const tierListCache = new LRUCache<TierListPayload>(1, 15 * 60 * 1000, {
  redisNamespace: "tierlist",
  staleWhileRevalidate: true,
});
const CACHE_KEY = "tierlist-cream-v3";

async function fetchTierList(): Promise<TierListPayload> {
  const [usageRes, characters] = await Promise.all([
    serverDb
      .from("character_usage_avg_stygian")
      .select("character_id, avg_usage_rate, cycles"),
    loadCharacters(),
  ]);

  assertNoDbError("tierlist character_usage_avg_stygian", usageRes.error);

  return computeTierList(usageRowsFromView(usageRes.data), characters);
}

export function getTierList(): Promise<TierListPayload> {
  return tierListCache.getOrSet(CACHE_KEY, fetchTierList);
}
