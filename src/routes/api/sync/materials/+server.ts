/**
 * Owned materials for the companion app (ADR-0045, docs/sync-materials.md).
 *
 * GET: the materials the planner knows. The app sends amounts for these only.
 * POST { materials }: replaces the player's saved amounts → { ok }.
 * Both take an app key only. The amounts are never sent back to the app.
 */
import type { RequestHandler } from "./$types";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { loadFromCdn } from "#lib/server/cdn-proxy.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { getPool } from "#lib/server/pool.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncMaterials } from "#lib/server/sync-materials.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";
import { saveSyncedMaterials } from "#lib/server/user-materials.js";
import { requireJsonObject } from "#lib/server/validation/core.js";
import { requireSyncedMaterials } from "#lib/server/validation/materials.js";

const headers = { "Cache-Control": "private, no-store" };

const loadCatalog = () =>
  loadFromCdn({
    route: "/api/sync/materials",
    what: "materials",
    load: getUpgradeCostsCatalog,
  });

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders(headers);
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  await requireAppKeyUser(request);
  return Response.json(syncMaterials(await loadCatalog()));
};

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  // Taken first, so a request that stalls below can't replace a later one.
  const arrivedAt = new Date().toISOString();
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const body = await requireJsonObject(request);
  const materials = requireSyncedMaterials(body.materials, await loadCatalog());
  await saveSyncedMaterials(getPool(), userId, materials, arrivedAt);
  return Response.json({ ok: true }, { headers });
};
