/**
 * POST /api/sync/upload
 *
 * A companion app sends the whole account as a GOOD file (ADR-0028).
 * `Authorization: Bearer <app key>` names the user; a session is not used.
 * Body: { format: "GOOD", characters, weapons, artifacts, achievements? }, other
 * keys ignored
 * → 200 { ok, changed }. `changed` is false when nothing differed.
 * Goals in the planner start from the new levels (`goalsAfterRoster`).
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { goalsDoc, rosterDoc } from "#lib/server/account-doc-tables.js";
import { saveCapture, saveCaptureGoals } from "#lib/server/capture-upload.js";
import { loadCharacters } from "#lib/server/characters.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";
import { userAchievements } from "#lib/server/user-achievements-table.js";
import { requireCapture } from "#lib/server/validation/capture.js";
import {
  assertNoDbError,
  requireJsonObject,
} from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const body = await requireJsonObject(request);
  const catalog = await loadCharacters();
  const capture = requireCapture(body, catalog);

  const input = { userId, catalog, capture };
  const saved = await saveCapture(rosterDoc, input);
  assertNoDbError("POST /api/sync/upload", saved.error);
  const goals = await saveCaptureGoals(goalsDoc, {
    ...input,
    roster: saved.roster,
    costs: getUpgradeCostsCatalog,
  });
  assertNoDbError("POST /api/sync/upload goals", goals.error);
  const achievements = await userAchievements.save(
    userId,
    capture.achievements,
  );
  assertNoDbError("POST /api/sync/upload achievements", achievements.error);
  const changed = saved.changed || goals.changed || achievements.changed;
  return Response.json({ ok: true, changed });
};
