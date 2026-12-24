/**
 * GET /api/sync/achievements
 *
 * The player's achievements for the companion app (docs/sync-achievements.md).
 */
import type { RequestHandler } from "./$types";
import { achievementCatalog } from "#lib/roster/achievement-catalog.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncAchievements } from "#lib/server/sync-achievements.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { userAchievements } from "#lib/server/user-achievements-table.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const { data, error } = await userAchievements.load(userId);
  assertNoDbError("GET /api/sync/achievements", error);
  return Response.json(syncAchievements(await achievementCatalog(), data));
};
