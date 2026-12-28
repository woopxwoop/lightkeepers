/**
 * GET/POST/DELETE /api/roster/materials
 *
 * The signed-in user's owned material amounts (ADR-0044). Imports save them
 * through POST /api/roster, never here.
 * GET → { account, saved }, where saved is { materials, updatedAt } or null.
 * DELETE { account } → { removed }: what was deleted, for Undo.
 * POST { account, materials, updatedAt } → { saved }: undo a removal. Amounts
 * saved since then stay, so `saved` may be those.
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
import { requireMaterialsRestore } from "#lib/server/validation/materials.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

const headers = { "Cache-Control": "private, no-store" };

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const saved = isPlaywrightE2e()
    ? null
    : await loadMaterials(getPool(), user.id);
  return Response.json({ account: user.id, saved }, { headers });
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
  const saved = await restoreMaterials(getPool(), user.id, removed);
  return Response.json({ saved }, { headers });
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { account } = await requireJsonObject(request);
  requireMatchingAccount(account, user.id);
  const removed = await removeMaterials(getPool(), user.id);
  return Response.json({ removed }, { headers });
};
