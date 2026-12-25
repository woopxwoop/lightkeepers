/**
 * GET /api/sync/characters
 *
 * Every character with the player's own levels and gear, for the companion app
 * (docs/sync-characters.md).
 */
import type { RequestHandler } from "./$types";
import { rosterDoc } from "#lib/server/account-doc-tables.js";
import { getCharacterSummaries } from "#lib/server/character-summary.js";
import { loadCharacters } from "#lib/server/characters.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncCharacters } from "#lib/server/sync-characters.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";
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
  const { data, error } = await syncCharacters(
    {
      roster: rosterDoc,
      catalog: getUpgradeCostsCatalog,
      characters: loadCharacters,
      summaries: getCharacterSummaries,
    },
    userId,
  );
  assertNoDbError("GET /api/sync/characters", error);
  return Response.json(data);
};
