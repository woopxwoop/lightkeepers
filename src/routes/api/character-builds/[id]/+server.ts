/**
 * GET /api/character-builds/[id]
 *
 * One character's recommended builds, ready to show in the companion app
 * (docs/sync-characters.md). The Traveler has one per element: PlayerBoy-Pyro.
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { appBuilds } from "#lib/characters/app-builds.js";
import {
  ensureEquipmentData,
  loadArtifactGuides,
} from "#lib/equipment/equipment-data.js";
import { getCharacterKit } from "#lib/server/character-kit.js";
import { getCharacterSummary } from "#lib/server/character-summary.js";
import {
  PUBLIC_CDN_CACHE_HEADERS,
  loadFromCdn,
} from "#lib/server/cdn-proxy.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforcePublicReadRateLimit } from "#lib/server/rate-limit.js";
import { plannerSimKey } from "#lib/utils.js";

export const GET: RequestHandler = async ({
  params,
  request,
  url,
  getClientAddress,
}) => {
  await enforcePublicReadRateLimit({ request, getClientAddress });
  // Only the desktop app reads this public route, and 0.2.0 omits v.
  requireFormatVersion(url, 1);
  const { id } = params;
  const builds = await loadFromCdn({
    route: `/api/character-builds/${JSON.stringify(id)}`,
    what: "character builds",
    load: async () => {
      const kit = await getCharacterKit(id);
      if (!kit) return null;
      const key = plannerSimKey(id, kit.name);
      const [summary, guides] = await Promise.all([
        getCharacterSummary(key),
        loadArtifactGuides(),
        ensureEquipmentData(),
      ]);
      return appBuilds(kit, summary, guides.get(key));
    },
  });
  if (!builds) error(404, "Unknown character");
  return Response.json(builds, { headers: PUBLIC_CDN_CACHE_HEADERS });
};
