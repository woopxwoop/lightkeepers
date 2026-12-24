/**
 * POST /api/sync/battle-records
 *
 * A companion app sends teams that beat a stage (ADR-0036,
 * docs/sync-battle-records.md).
 * `Authorization: Bearer <app key>` names the user; a session is not used.
 * → 200 { ok, saved, unknownSeasons, unknownCharacters, notSaved }, where
 * `saved` is how many seasons were stored.
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { winsNotSaved } from "#lib/boards/battle-teams.js";
import { writeBattleTeams } from "#lib/server/battle-teams-store.js";
import { getPool } from "#lib/server/pool.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { theaterSeasonsOrNone } from "#lib/server/theater.js";
import { requireBattleTeams } from "#lib/server/validation/battle-records.js";
import { requireJsonObject } from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const body = await requireJsonObject(request);
  const seasons = body.theater ? await theaterSeasonsOrNone() : [];
  const upload = requireBattleTeams(body, seasons);
  const { saved, unknownCharacters } = await writeBattleTeams(
    getPool(),
    userId,
    upload,
  );
  return Response.json({
    ok: true,
    saved,
    unknownSeasons: upload.unknownSeasons,
    unknownCharacters,
    notSaved: winsNotSaved(upload, unknownCharacters),
  });
};
