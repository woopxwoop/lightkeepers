/**
 * GET/POST/DELETE /api/roster/materials
 *
 * The signed-in user's owned material amounts (ADR-0044). Imports save them
 * through POST /api/roster, never here.
 * Every reply is { account, saved, removedAt }: what is saved now, as
 * { materials, updatedAt } or null, and the date of removed amounts or null.
 * DELETE { account, updatedAt } removes the amounts with that date.
 * POST { account, materials, updatedAt } undoes that.
 * Neither touches amounts saved since.
 */
import type { RequestHandler } from "./$types";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { getPool } from "#lib/server/pool.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import {
  loadMaterials,
  removeMaterials,
  restoreMaterials,
} from "#lib/server/user-materials.js";
import { requireJsonObject, requireUser } from "#lib/server/validation/core.js";
import {
  requireMaterialsRemoval,
  requireMaterialsRestore,
} from "#lib/server/validation/materials.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

const headers = { "Cache-Control": "private, no-store" };

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const state = isPlaywrightE2e()
    ? { saved: null, removedAt: null }
    : await loadMaterials(getPool(), user.id);
  return Response.json({ account: user.id, ...state }, { headers });
};

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { account, ...removed } = requireMaterialsRestore(
    await requireJsonObject(request),
  );
  // Another tab may have signed in to a different account since.
  requireMatchingAccount(account, user.id);
  const state = await restoreMaterials(getPool(), user.id, removed);
  return Response.json({ account: user.id, ...state }, { headers });
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { account, updatedAt } = requireMaterialsRemoval(
    await requireJsonObject(request),
  );
  requireMatchingAccount(account, user.id);
  const state = await removeMaterials(getPool(), user.id, updatedAt);
  return Response.json({ account: user.id, ...state }, { headers });
};
