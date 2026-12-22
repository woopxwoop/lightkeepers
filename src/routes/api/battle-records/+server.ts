/**
 * POST /api/battle-records
 *
 * Saves the signed-in user's Abyss, Theater and Stygian seasons (ADR-0034).
 * { account, refresh } → { saved }, where `refresh` is a Battle Chronicle file;
 * only its allowed fields are stored.
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { battleChronicleImportPayload } from "#lib/boards/battle-chronicle.js";
import {
  battleRecords,
  type BattleRecord,
} from "#lib/boards/battle-records.js";
import { saveBattleRecords } from "#lib/server/battle-records.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { requireJsonObject, requireUser } from "#lib/server/validation/core.js";
import { requireMatchingAccount } from "#lib/server/validation/roster.js";

function requireBattleRecords(value: unknown): BattleRecord[] {
  try {
    return battleRecords(battleChronicleImportPayload(value));
  } catch {
    throw error(400, "Invalid battle records.");
  }
}

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const records = requireBattleRecords(body.refresh);
  await saveBattleRecords(user.id, records);
  return Response.json({ saved: records.length });
};
