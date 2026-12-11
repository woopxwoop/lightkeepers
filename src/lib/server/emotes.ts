/**
 * Server fetch for the character emote catalog.
 * Source: `genshin/data/emotes.json` on the asset CDN.
 */
import { LRUCache } from "#lib/server/cache.js";
import { fetchWithTimeout } from "#lib/cdn-fetch.js";
import type { EmoteIndex } from "#lib/types/emote.js";

const CDN_EMOTES = "https://api.lightkeepers.moe/genshin/data/emotes.json";

const cache = new LRUCache<EmoteIndex>(1, 15 * 60 * 1000, {
  redisNamespace: "emotes",
});

async function fetchEmoteIndex(): Promise<EmoteIndex> {
  const res = await fetchWithTimeout(CDN_EMOTES);
  if (!res.ok) throw new Error(`emotes CDN HTTP ${res.status}`);
  return (await res.json()) as EmoteIndex;
}

export async function getEmoteIndex(): Promise<EmoteIndex> {
  return cache.getOrSet("emotes", fetchEmoteIndex);
}
