/**
 * GET/POST/DELETE /api/calculator-goals
 *
 * Auth-gated upgrade-goal sync. Mirrors `/api/roster`.
 * GET → { goals, rev, account }. POST { goals, baseRev?, account?, goalLimit? }
 * → 200 { ok, rev } or 409 { goals, rev } when `baseRev` is stale
 * (`#lib/server/account-doc.js`). `goalLimit` is how many goals the client
 * shows; without it (older clients) stored goals past 64 are kept, and that
 * write is answered with the 409 body so the client merges what was stored.
 */

import type { RequestHandler } from "./$types";
import { serverDb } from "#lib/server/supabaseServer.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import {
  accountDocWriteResponse,
  goalsDoc,
  goalsToStore,
} from "#lib/server/account-doc-tables.js";
import {
  assertNoDbError,
  requireJsonObject,
  requireUser,
} from "#lib/server/validation/core.js";
import {
  requireCalculatorGoals,
  requireClientGoalLimit,
} from "#lib/server/validation/goals.js";
import {
  requireBaseRev,
  requireExpectedAccount,
  requireMatchingAccount,
} from "#lib/server/validation/roster.js";

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);

  const { data, rev, error: err } = await goalsDoc.read(user.id, "goals");
  assertNoDbError("GET /api/calculator-goals", err);

  return Response.json({ goals: data, rev, account: user.id });
};

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);

  const label = "POST /api/calculator-goals";
  const body = await requireJsonObject(request);
  const sent = requireCalculatorGoals(body.goals);
  const baseRev = requireBaseRev(body.baseRev);
  const clientLimit = requireClientGoalLimit(body.goalLimit);
  requireExpectedAccount(body.account, user.id);

  const { goals, keptUnseen } = await goalsToStore({
    label,
    userId: user.id,
    goals: sent,
    baseRev,
    clientLimit,
  });
  return accountDocWriteResponse({
    label,
    doc: goalsDoc,
    userId: user.id,
    column: "goals",
    result: await goalsDoc.write(user.id, { goals }, baseRev),
    storedDiffers: keptUnseen,
  });
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const { error: err } = await serverDb
    .from("user_calculator_goals")
    .delete()
    .eq("user_id", user.id);
  assertNoDbError("DELETE /api/calculator-goals", err);

  return Response.json({ ok: true });
};
