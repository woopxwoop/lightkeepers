/**
 * Sync keys bound to the service-role client, and the one gate that accepts
 * them. Only companion uploads and planner goal reads accept keys (ADR-0028/0031):
 * a key never stands in for a session.
 */

import { error } from "@sveltejs/kit";
import { serverDb } from "#lib/server/supabaseServer.js";
import {
  bearerSyncKey,
  syncKeyTable,
  type SyncKeyDb,
} from "#lib/server/sync-keys.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

export const syncKeys = syncKeyTable(serverDb as unknown as SyncKeyDb);

/** The user id behind the request's sync key; 401 without a valid one. */
export async function requireSyncKeyUser(request: Request): Promise<string> {
  const key = bearerSyncKey(request);
  if (!key) throw error(401, "Unauthorized");
  const { userId, error: err } = await syncKeys.userFor(key);
  assertNoDbError("sync key lookup", err);
  if (!userId) throw error(401, "Unauthorized");
  return userId;
}
