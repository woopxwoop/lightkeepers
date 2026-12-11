/**
 * GET /api/emotes
 *
 * Proxies `genshin/data/emotes.json` (character name_id → pickable emotes).
 */
import type { RequestHandler } from "./$types";
import {
  PUBLIC_CDN_CACHE_HEADERS,
  loadFromCdn,
} from "#lib/server/cdn-proxy.js";
import { getEmoteIndex } from "#lib/server/emotes.js";

export const GET: RequestHandler = async () => {
  const payload = await loadFromCdn({
    route: "/api/emotes",
    what: "emote catalog",
    load: getEmoteIndex,
  });
  return Response.json(payload, { headers: PUBLIC_CDN_CACHE_HEADERS });
};
