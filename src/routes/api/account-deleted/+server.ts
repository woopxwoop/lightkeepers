/**
 * POST /api/account-deleted
 *
 * Whether an account no longer exists, for a browser whose deletion reply was
 * lost. Not auth-gated: after a deletion there is no session left to ask with,
 * and a missing session alone could be a sign-out in another tab. The id is
 * random and only its own account ever sees it; nothing but yes / no is
 * returned.
 *
 * Body: { account: string }
 * Rate limit: 60 requests / minute / IP (shared).
 */
import type { RequestHandler } from "./$types";
import { isAccountDeleted } from "#lib/server/account-deletion.js";
import { getAuth } from "#lib/server/auth.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import {
  requireAccountId,
  requireJsonObject,
} from "#lib/server/validation/core.js";

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const body = await requireJsonObject(request);
  const account = requireAccountId(body.account);
  return Response.json(
    { deleted: await isAccountDeleted(getAuth(), account) },
    { headers: { "Cache-Control": "no-store" } },
  );
};
