/** Only routes under /api/sync/ accept app keys (ADR-0037). */
import { error } from "@sveltejs/kit";
import {
  appKeyTable,
  bearerAppKey,
  type AppKeyDb,
} from "#lib/server/app-keys.js";
import { serverDb } from "#lib/server/supabaseServer.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

export const appKeys = appKeyTable(serverDb as unknown as AppKeyDb);

export async function requireAppKeyUser(request: Request): Promise<string> {
  const key = bearerAppKey(request);
  if (!key) throw error(401, "Unauthorized");
  const { userId, error: err } = await appKeys.userFor(key);
  assertNoDbError("app key lookup", err);
  if (!userId) throw error(401, "Unauthorized");
  return userId;
}
