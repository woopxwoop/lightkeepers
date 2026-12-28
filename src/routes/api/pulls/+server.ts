/**
 * GET/POST/DELETE /api/pulls
 *
 * The signed-in user's wish history (ADR-0043), one entry per game UID.
 * GET → { account, histories }, for `bannerPity`.
 * POST { account, uid, pulls } → { ok, added }. Never loses a pull: sending them
 * again changes nothing. 409 when they disagree with the saved ones.
 * DELETE { account, uid } → { ok }. Removes one game account's pulls.
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { getPool } from "#lib/server/pool.js";
import { loadPulls, removePulls, savePulls } from "#lib/server/pulls-store.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireJsonObject, requireUser } from "#lib/server/validation/core.js";
import {
  requirePullRemoval,
  requirePullUpload,
} from "#lib/server/validation/pulls.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

const headers = { "Cache-Control": "private, no-store" };

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const histories = isPlaywrightE2e()
    ? []
    : await loadPulls(getPool(), user.id);
  return Response.json({ account: user.id, histories }, { headers });
};

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { account, uid, pulls } = requirePullUpload(
    await requireJsonObject(request),
  );
  // Another tab may have signed in to a different account since.
  requireMatchingAccount(account, user.id);
  const { added } = await savePulls(getPool(), user.id, { uid, pulls });
  return Response.json({ ok: true, added }, { headers });
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const { account, uid } = requirePullRemoval(await requireJsonObject(request));
  requireMatchingAccount(account, user.id);
  await removePulls(getPool(), user.id, uid);
  return Response.json({ ok: true }, { headers });
};
