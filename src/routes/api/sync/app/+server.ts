/**
 * POST/DELETE /api/sync/app
 *
 * The companion app's side of connecting (ADR-0037, docs/sync-connect.md).
 * No session: a code or a key is the proof.
 * POST { code, verifier } → { key }, the only response that contains it, or
 * 400 when the code is unknown, used, expired or another app's.
 * DELETE with `Authorization: Bearer <app key>` ends that key → { ok }.
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { APP_KEY_PREFIX } from "#lib/server/app-keys.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { appKeys } from "#lib/server/sync-key-auth.js";
import { bearerSyncKey } from "#lib/server/sync-keys.js";
import { requireConnectSecret } from "#lib/server/validation/app-connect.js";
import {
  assertNoDbError,
  requireJsonObject,
} from "#lib/server/validation/core.js";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const body = await requireJsonObject(request);
  const code = requireConnectSecret(body.code, "code");
  const verifier = requireConnectSecret(body.verifier, "verifier");

  const { key, error: err } = await appKeys.trade(code, verifier);
  assertNoDbError("POST /api/sync/app", err);
  if (!key) throw error(400, "This code has expired. Connect again.");
  return Response.json({ key }, NO_STORE);
};

export const DELETE: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const key = bearerSyncKey(request);
  if (!key?.startsWith(APP_KEY_PREFIX)) throw error(401, "Unauthorized");
  const { error: err } = await appKeys.revokeKey(key);
  assertNoDbError("DELETE /api/sync/app", err);
  return Response.json({ ok: true }, NO_STORE);
};
