/**
 * GET /api/theater
 *
 * Proxies `genshin/data/theater-seasons.json` (the newest Theater seasons).
 */
import type { RequestHandler } from "./$types";
import {
  PUBLIC_CDN_CACHE_HEADERS,
  loadFromCdn,
} from "#lib/server/cdn-proxy.js";
import { getTheaterSeasons } from "#lib/server/theater.js";

export const GET: RequestHandler = async () => {
  const payload = await loadFromCdn({
    route: "/api/theater",
    what: "Theater seasons",
    load: getTheaterSeasons,
  });
  return Response.json(payload, { headers: PUBLIC_CDN_CACHE_HEADERS });
};
