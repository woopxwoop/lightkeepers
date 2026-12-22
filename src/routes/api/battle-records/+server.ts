/**
 * POST /api/battle-records
 *
 * Saves the signed-in user's Abyss, Theater and Stygian seasons (ADR-0034).
 * { account, refresh } → { saved }, where `refresh` is a Battle Chronicle file;
 * only its allowed fields are stored.
 */
import type { RequestHandler } from "./$types";
import { writeBattleRecords } from "#lib/server/battle-records-store.js";
import { getPool } from "#lib/server/pool.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireBattleRefresh } from "#lib/server/validation/battle-records.js";
import { requireJsonObject, requireUser } from "#lib/server/validation/core.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const refresh = requireBattleRefresh(body.refresh);
  await writeBattleRecords(getPool(), { userId: user.id, ...refresh });
  return Response.json({ saved: refresh.records.length });
};
