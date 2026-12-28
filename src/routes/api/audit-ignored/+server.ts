/**
 * GET/POST /api/audit-ignored
 *
 * The characters the signed-in player ignores in the Build Audit.
 * GET → { ignored, rev, account }. POST { ignored, baseRev, account }
 * → 200 { ok, rev } or 409 { ignored, rev } when `baseRev` is stale
 * (`#lib/server/account-doc.js`).
 */

import type { RequestHandler } from "./$types";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import {
  accountDocWriteResponse,
  ignoredDoc,
} from "#lib/server/account-doc-tables.js";
import {
  assertNoDbError,
  requireJsonObject,
  requireUser,
} from "#lib/server/validation/core.js";
import { requireIgnoredWrite } from "#lib/server/validation/audit-ignored.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);

  const { data, rev, error: err } = await ignoredDoc.read(user.id, "ignored");
  assertNoDbError("GET /api/audit-ignored", err);

  return Response.json({ ignored: data, rev, account: user.id });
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
  const { ignored, baseRev } = requireIgnoredWrite(body);

  return accountDocWriteResponse({
    label: "POST /api/audit-ignored",
    doc: ignoredDoc,
    userId: user.id,
    column: "ignored",
    result: await ignoredDoc.write(user.id, { ignored }, baseRev),
  });
};
