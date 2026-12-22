/**
 * GET /api/achievements
 *
 * The signed-in user's in-game achievements. Null until the companion app has
 * uploaded some.
 */

import type { RequestHandler } from "./$types";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { assertNoDbError, requireUser } from "#lib/server/validation/core.js";
import { userAchievements } from "#lib/server/user-achievements-table.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  if (isPlaywrightE2e()) return Response.json({ achievements: null });

  const { data, error: err } = await userAchievements.load(user.id);
  assertNoDbError("GET /api/achievements", err);

  return Response.json({ achievements: data });
};
