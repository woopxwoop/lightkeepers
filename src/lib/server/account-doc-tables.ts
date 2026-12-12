/**
 * The app's account-document tables, bound to the service-role client.
 * The only place `serverDb` is narrowed to `AccountDocDb`.
 */

import { serverDb } from "#lib/server/supabaseServer.js";
import {
  accountDocTable,
  type AccountDocDb,
  type AccountDocWrite,
  type BaseRev,
} from "#lib/server/account-doc.js";
import { writeGoalsFromClient } from "#lib/server/goals-write.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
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
 * Write goals from a client that shows `clientLimit` goals, keeping stored
 * goals it never saw (`writeGoalsFromClient`). Pass the result to
 * `accountDocWriteResponse` with `storedDiffers: keptUnseen`.
 */
export function writeClientGoals(input: {
  userId: string;
  goals: CalculatorGoal[];
  baseRev: BaseRev;
  clientLimit: number;
}): Promise<{ result: AccountDocWrite; keptUnseen: boolean }> {
  return writeGoalsFromClient(goalsDoc, input);
}

/**
 * Delete everything the app stores for an account. Throws when a row could
 * not be deleted; running it again is safe.
 */
export async function deleteAccountDocs(userId: string): Promise<void> {
  const results = await Promise.all([
    serverDb.from("user_rosters").delete().eq("user_id", userId),
    serverDb.from("user_calculator_goals").delete().eq("user_id", userId),
  ]);
  for (const { error } of results) assertNoDbError("deleteAccountDocs", error);
}
