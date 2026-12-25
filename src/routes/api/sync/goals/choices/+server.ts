/**
 * GET /api/sync/goals/choices
 *
 * What the companion app can add a goal for (docs/sync-goals.md), for an app
 * key only → { choices: { kind, item, name, owned, icon? }[] }, owned first.
 */
import type { RequestHandler } from "./$types";
import { goalChoices } from "#lib/server/goal-edit.js";
import { goalEditSources } from "#lib/server/goal-edit-sources.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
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
  const { choices, error } = await goalChoices(goalEditSources, userId);
  assertNoDbError("GET /api/sync/goals/choices", error);
  return Response.json({ choices });
};
