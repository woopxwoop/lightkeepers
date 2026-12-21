import { requireSyncGoalScope } from "#lib/server/validation/goals.js";
import type { RequestHandler } from "./$types";
import { goalsDoc } from "#lib/server/account-doc-tables.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncGoals } from "#lib/server/sync-goals.js";
import { requireSyncKeyUser } from "#lib/server/sync-key-auth.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";
import { assertNoDbError } from "#lib/server/validation/core.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  await enforceApiRateLimit({ request, getClientAddress });
  const userId = await requireSyncKeyUser(request);
  const scope = requireSyncGoalScope(url.searchParams);
  const { data, error } = await goalsDoc.read(userId, "goals");
  assertNoDbError("GET /api/sync/goals", error);
  return Response.json(await syncGoals(data, getUpgradeCostsCatalog, scope));
};
