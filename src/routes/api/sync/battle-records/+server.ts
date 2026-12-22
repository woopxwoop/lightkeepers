/**
 * POST /api/sync/battle-records
 *
 * A companion app sends a Battle Chronicle refresh (ADR-0034).
 * `Authorization: Bearer <sync key>` names the user; a session is not used.
 * The body is the refresh file (docs/sync-battle-records.md).
 * → 200 { ok, saved }. `saved` is how many seasons were stored.
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { writeBattleRecords } from "#lib/server/battle-records-store.js";
import { getPool } from "#lib/server/pool.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireSyncKeyUser } from "#lib/server/sync-key-auth.js";
import { requireBattleRefresh } from "#lib/server/validation/battle-records.js";
import { requireJsonObject } from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const userId = await requireSyncKeyUser(request);
  const refresh = requireBattleRefresh(await requireJsonObject(request));
  await writeBattleRecords(getPool(), { userId, ...refresh });
  return Response.json({ ok: true, saved: refresh.records.length });
};
