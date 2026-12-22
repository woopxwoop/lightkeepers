/**
 * Sync keys and app keys bound to the service-role client, and the one gate
 * that accepts them. Only routes under `/api/sync/` do (ADR-0028/0037): a key
 * never stands in for a session.
 */

import { error } from "@sveltejs/kit";
import {
  APP_KEY_PREFIX,
  appKeyTable,
  refusePastedKey,
  type AppKeyDb,
} from "#lib/server/app-keys.js";
import { serverDb } from "#lib/server/supabaseServer.js";
import {
  bearerSyncKey,
  syncKeyTable,
  type SyncKeyDb,
} from "#lib/server/sync-keys.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

export const syncKeys = syncKeyTable(serverDb as unknown as SyncKeyDb);
export const appKeys = appKeyTable(serverDb as unknown as AppKeyDb);

/**
 * As `requireSyncKeyUser`, for what only a connected app may do (ADR-0037):
 * a pasted key gets 403.
 */
export async function requireAppKeyUser(request: Request): Promise<string> {
  refusePastedKey(request);
  return requireSyncKeyUser(request);
}

/**
 * The user id behind the request's key, pasted or connected; 401 without a
 * valid one.
 */
export async function requireSyncKeyUser(request: Request): Promise<string> {
  const key = bearerSyncKey(request);
  if (!key) throw error(401, "Unauthorized");
  const { userId, error: err } = await (
    key.startsWith(APP_KEY_PREFIX) ? appKeys : syncKeys
  ).userFor(key);
  assertNoDbError("sync key lookup", err);
  if (!userId) throw error(401, "Unauthorized");
  return userId;
}
