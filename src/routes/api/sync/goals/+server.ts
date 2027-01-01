/**
 * Planner goals for the companion app (docs/sync-goals.md).
 *
 * GET: every goal and the scoped totals, for an app key.
 * POST: one change (ADR-0037), for an app key only → { ok }, 404 when the goal
 * was removed elsewhere, 409 when the change can't be made.
 */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { goalsDoc } from "#lib/server/account-doc-tables.js";
import { saveGoalEdit } from "#lib/server/goal-edit.js";
import { goalEditSources } from "#lib/server/goal-edit-sources.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { syncGoals } from "#lib/server/sync-goals.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";
import {
  assertNoDbError,
  requireJsonObject,
} from "#lib/server/validation/core.js";
import {
  requireGoalEdit,
  requireSyncGoalNeeds,
  requireSyncGoalScope,
} from "#lib/server/validation/goals.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const scope = requireSyncGoalScope(url.searchParams);
  const needs = requireSyncGoalNeeds(url.searchParams);
  const { data, error: err } = await goalsDoc.read(userId, "goals");
  assertNoDbError("GET /api/sync/goals", err);
  return Response.json(
    await syncGoals(data, getUpgradeCostsCatalog, scope, { needs }),
  );
};

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const edit = requireGoalEdit(await requireJsonObject(request));
  const result = await saveGoalEdit(goalEditSources, { userId, edit });
  if (result.status === "error") {
    assertNoDbError(
      "POST /api/sync/goals",
      result.error ?? new Error("write failed"),
    );
  }
  if (result.status === "gone") throw error(404, "This goal was removed.");
  if (result.status === "refused") throw error(409, result.error);
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
};
