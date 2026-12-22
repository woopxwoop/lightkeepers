/**
 * POST /api/sync/battle-records
 *
 * A companion app sends teams that beat a stage, or a Battle Chronicle refresh
 * (ADR-0034).
 * `Authorization: Bearer <sync key>` names the user; a session is not used.
 * `version: 2` in the body means teams (docs/sync-battle-records.md).
 * → 200 { ok, saved }, where `saved` is how many seasons were stored. Version 2
 * adds `unknownSeasons`, `unknownCharacters` and `notSaved`.
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { winsNotSaved } from "#lib/boards/battle-teams.js";
import { writeBattleRecords } from "#lib/server/battle-records-store.js";
import { writeBattleTeams } from "#lib/server/battle-teams-store.js";
import { getPool } from "#lib/server/pool.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireSyncKeyUser } from "#lib/server/sync-key-auth.js";
import { theaterSeasonsOrNone } from "#lib/server/theater.js";
import {
  requireBattleRefresh,
  requireBattleTeams,
} from "#lib/server/validation/battle-records.js";
import { requireJsonObject } from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const userId = await requireSyncKeyUser(request);
  const body = await requireJsonObject(request);
  if (body.version === 2) {
    const seasons = body.theater ? await theaterSeasonsOrNone() : [];
    const upload = requireBattleTeams(body, seasons);
    const { saved, unknownCharacters } = await writeBattleTeams(
      getPool(),
      userId,
      upload,
    );
    const { unknownSeasons } = upload;
    return Response.json({
      ok: true,
      saved,
      unknownSeasons,
      unknownCharacters,
      notSaved: winsNotSaved(upload, unknownCharacters),
    });
  }
  const refresh = requireBattleRefresh(body);
  await writeBattleRecords(getPool(), { userId, ...refresh });
  return Response.json({ ok: true, saved: refresh.records.length });
};
