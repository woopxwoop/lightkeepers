/**
 * GET /api/sync/endgame
 *
 * The player's Abyss and Stygian boards and Theater cast, for the companion
 * app (docs/sync-endgame.md).
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { rosterDoc } from "#lib/server/account-doc-tables.js";
import { loadCharacters } from "#lib/server/characters.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { loadStaticBoards } from "#lib/server/static-boards.js";
import { syncEndgame } from "#lib/server/sync-endgame.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { getTheaterSeasons } from "#lib/server/theater.js";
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

  const mode = url.searchParams.get("mode");
  if (mode !== null && mode !== "abyss" && mode !== "stygian") {
    throw error(400, "mode must be abyss or stygian.");
  }
  const utcOffset = Number(url.searchParams.get("utc_offset") ?? 0);
  if (!(Math.abs(utcOffset) <= 14)) {
    throw error(400, "utc_offset must be between -14 and 14.");
  }

  const { data, error: err } = await syncEndgame(
    {
      roster: rosterDoc,
      characters: loadCharacters,
      boards: loadStaticBoards,
      seasons: getTheaterSeasons,
    },
    userId,
    {
      mode: mode ?? undefined,
      pins: Object.fromEntries(url.searchParams),
      now: new Date(),
      utcOffset,
    },
  );
  assertNoDbError("GET /api/sync/endgame", err);
  return Response.json(data);
};
