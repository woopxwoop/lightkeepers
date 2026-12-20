/**
 * POST /api/sync/upload
 *
 * A companion app sends the whole account as a GOOD file (ADR-0028).
 * `Authorization: Bearer <sync key>` names the user; a session is not used.
 * Body: { format: "GOOD", characters, weapons, artifacts }, other keys ignored
 * → 200 { ok, changed }. `changed` is false when nothing differed.
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { rosterDoc } from "#lib/server/account-doc-tables.js";
import { saveCapture } from "#lib/server/capture-upload.js";
import { loadCharacters } from "#lib/server/characters.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireSyncKeyUser } from "#lib/server/sync-key-auth.js";
import { requireCapture } from "#lib/server/validation/capture.js";
import {
  assertNoDbError,
  requireJsonObject,
} from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const userId = await requireSyncKeyUser(request);
  const body = await requireJsonObject(request);
  const catalog = await loadCharacters();
  const capture = requireCapture(body, catalog);

  const saved = await saveCapture(rosterDoc, { userId, catalog, capture });
  assertNoDbError("POST /api/sync/upload", saved.error);
  return Response.json({ ok: true, changed: saved.changed });
};
