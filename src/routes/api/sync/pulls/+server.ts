/** Upload one game account's wish history (docs/sync-pulls.md). */
import type { RequestHandler } from "./$types";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { getPool } from "#lib/server/pool.js";
import { savePulls } from "#lib/server/pulls-store.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireJsonObject } from "#lib/server/validation/core.js";
import { requireSyncedPulls } from "#lib/server/validation/pulls.js";

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const batch = requireSyncedPulls(await requireJsonObject(request));
  const { added } = await savePulls(getPool(), userId, batch);
  return Response.json(
    { ok: true, added },
    { headers: { "Cache-Control": "private, no-store" } },
  );
};
