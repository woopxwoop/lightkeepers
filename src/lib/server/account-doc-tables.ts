/**
 * The app's account-document tables, bound to the service-role client.
 * The only place `serverDb` is narrowed to `AccountDocDb`.
 */

import { serverDb } from "#lib/server/supabaseServer.js";
import {
  accountDocTable,
  type AccountDocDb,
  type AccountDocWrite,
} from "#lib/server/account-doc.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import {
  goalsForClientWrite,
  MAX_CALCULATOR_GOALS,
  parseGoalsState,
} from "#lib/planner/calculator-goals.js";
import type { CalculatorGoal } from "#lib/types/calculator-goals.js";

const db = serverDb as unknown as AccountDocDb;

export const rosterDoc = accountDocTable(db, "user_rosters");
export const goalsDoc = accountDocTable(db, "user_calculator_goals");

type AccountDoc = ReturnType<typeof accountDocTable>;

/**
 * Turn a write result into the route response: `200 { ok, rev, ...extra }`,
 * or `409 { [column], rev }` carrying the server's current copy so the
 * client can merge. Database errors become the generic 500.
 *
 * `storedDiffers`: the write landed, but the server stored more than the
 * client sent. A 200 would let the client take its own copy for the stored
 * one, so it gets the 409 instead and merges what was stored.
 */
export async function accountDocWriteResponse(input: {
  label: string;
  doc: AccountDoc;
  userId: string;
  column: string;
  result: AccountDocWrite;
  extra?: Record<string, unknown>;
  storedDiffers?: boolean;
}): Promise<Response> {
  const { label, doc, userId, column, result } = input;
  if (result.status === "error") {
    assertNoDbError(label, result.error ?? new Error("write failed"));
  }
  if (result.status === "written" && !input.storedDiffers) {
    return Response.json({ ok: true, rev: result.rev, ...input.extra });
  }
  const current = await doc.read(userId, column);
  assertNoDbError(label, current.error);
  return Response.json(
    { [column]: current.data, rev: current.rev },
    { status: 409 },
  );
}

/**
 * Goals to store for a write from a client that shows only `clientLimit`
 * goals (an open tab from before the cap was raised). It never saw the
 * stored goals past that limit, so they are kept rather than deleted.
 *
 * Kept from the copy the write replaces: the one at `baseRev`, or the
 * current one for a legacy write without `baseRev`. A stale `baseRev` is
 * refused with a 409 anyway, and a create (`null`) replaces nothing.
 *
 * `keptUnseen`: goals were kept. That client records what it sent as the
 * stored copy, so the response must hand it the real one (a 409 via
 * `accountDocWriteResponse`'s `storedDiffers`). Otherwise its next save
 * would start from its own list, and the kept goals, now within the first
 * `clientLimit`, would look seen and be deleted.
 */
export async function goalsToStore(input: {
  label: string;
  userId: string;
  goals: CalculatorGoal[];
  baseRev: string | null | undefined;
  clientLimit: number;
}): Promise<{ goals: CalculatorGoal[]; keptUnseen: boolean }> {
  const { label, userId, goals, baseRev, clientLimit } = input;
  const unchanged = { goals, keptUnseen: false };
  if (clientLimit >= MAX_CALCULATOR_GOALS || baseRev === null) return unchanged;
  const current = await goalsDoc.read(userId, "goals");
  assertNoDbError(label, current.error);
  if (baseRev !== undefined && current.rev !== baseRev) return unchanged;
  const stored = parseGoalsState({ goals: current.data }).goals;
  return goalsForClientWrite(goals, stored, clientLimit);
}
