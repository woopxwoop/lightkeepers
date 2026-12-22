/**
 * GET/POST/DELETE /api/sync/apps
 *
 * The signed-in user's connected computers (ADR-0037). POST allows the app
 * that opened `/connect` and returns a one-time code, which it trades at
 * `/api/sync/app`. POST and DELETE name the account, so a tab still showing
 * another one can't change it.
 * GET → { apps }, POST { account, name, challenge } → { code } or 409 when
 * there are too many, DELETE { account, id } → { ok }.
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { MAX_APPS } from "#lib/server/app-keys.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { appKeys } from "#lib/server/sync-key-auth.js";
import {
  requireAppId,
  requireAppName,
  requireConnectSecret,
} from "#lib/server/validation/app-connect.js";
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
  const { apps, error: err } = await appKeys.list(user.id);
  assertNoDbError("GET /api/sync/apps", err);
  return Response.json({ apps }, NO_STORE);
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
  const name = requireAppName(body.name);
  const challenge = requireConnectSecret(body.challenge, "challenge");

  const allowed = await appKeys.allow(user.id, name, challenge);
  assertNoDbError("POST /api/sync/apps", allowed.error);
  if (allowed.full) {
    throw error(409, `Disconnect one of your ${MAX_APPS} computers first.`);
  }
  return Response.json({ code: allowed.code }, NO_STORE);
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

  const { error: err } = await appKeys.revoke(user.id, requireAppId(body.id));
  assertNoDbError("DELETE /api/sync/apps", err);
  return Response.json({ ok: true }, NO_STORE);
};
