/**
 * GET /api/codes
 *
 * Proxies `genshin/data/codes.json` (redemption codes that work). Cached, so
 * callers pick what to show with `shownCodes()`.
 */
import type { RequestHandler } from "./$types";
import {
  PUBLIC_CDN_CACHE_HEADERS,
  loadFromCdn,
} from "#lib/server/cdn-proxy.js";
import { getRedemptionCodes } from "#lib/server/redemption-codes.js";

export const GET: RequestHandler = async () => {
  const payload = await loadFromCdn({
    route: "/api/codes",
    what: "redemption codes",
    load: getRedemptionCodes,
  });
  return Response.json(payload, { headers: PUBLIC_CDN_CACHE_HEADERS });
};
