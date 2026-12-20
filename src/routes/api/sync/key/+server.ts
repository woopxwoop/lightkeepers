/**
 * GET/POST/DELETE /api/sync/key
 *
 * The signed-in user's sync key (ADR-0028). POST makes one, ending any
 * previous key, and is the only response that contains it. POST and DELETE
 * name the account, so a tab still showing another one can't change it.
 * GET → { info }, POST { account } → { key, info }, DELETE { account } → { ok }.
 */
import type { RequestHandler } from "./$types";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncKeys } from "#lib/server/sync-key-auth.js";
import {
  assertNoDbError,
  requireJsonObject,
  requireUser,
} from "#lib/server/validation/core.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { data, error: err } = await syncKeys.info(user.id);
  assertNoDbError("GET /api/sync/key", err);
  return Response.json({ info: data }, NO_STORE);
};

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const { key, info, error: err } = await syncKeys.create(user.id);
  assertNoDbError("POST /api/sync/key", err);
  return Response.json({ key, info }, NO_STORE);
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const { error: err } = await syncKeys.revoke(user.id);
  assertNoDbError("DELETE /api/sync/key", err);
  return Response.json({ ok: true }, NO_STORE);
};
