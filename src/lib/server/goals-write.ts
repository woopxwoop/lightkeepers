/**
 * A goals write from a client that shows only `clientLimit` goals (an open
 * tab from before the cap was raised). It never saw the stored goals past
 * that limit, so they are kept rather than deleted.
 *
 * No `$env` imports: `account-doc-tables.ts` binds it to `goalsDoc`, tests
 * pass a fake table.
 */

import {
  goalsForClientWrite,
  MAX_CALCULATOR_GOALS,
  parseGoalsState,
} from "#lib/planner/calculator-goals.js";
import type {
  AccountDocRead,
  AccountDocWrite,
  BaseRev,
} from "#lib/server/account-doc.js";
import type { CalculatorGoal } from "#lib/types/calculator-goals.js";

/** The part of `accountDocTable(...)` this module uses. */
export type GoalsTable = {
  read(userId: string, column: string): Promise<AccountDocRead>;
  write(
    userId: string,
    columns: Record<string, unknown>,
    baseRev: BaseRev,
  ): Promise<AccountDocWrite>;
};

/** Same bound as `writeLegacy` in `account-doc.ts`. */
const LEGACY_WRITE_ATTEMPTS = 5;

/**
 * Write `goals` for `userId`, keeping stored goals past `clientLimit`.
 *
 * Kept from the copy the write replaces, read together with its revision:
 *
 *   clientLimit ≥ cap → a plain write under the `baseRev` rule
 *   baseRev null      → create only; it replaces nothing
 *   baseRev string    → kept from the copy at `baseRev`; a stale `baseRev`
 *                       is a conflict (409) as for any write
 *   baseRev absent    → legacy: each attempt reads the goals and revision,
 *                       recomputes what to keep, and writes only while that
 *                       revision is still stored. A lost race reads again,
 *                       so kept goals always come from the copy replaced.
 *
 * `keptUnseen`: goals were kept. That client records what it sent as the
 * stored copy, so the response must hand it the real one (a 409 via
 * `accountDocWriteResponse`'s `storedDiffers`). Otherwise its next save
 * would start from its own list, and the kept goals, now within the first
 * `clientLimit`, would look seen and be deleted.
 */
export async function writeGoalsFromClient(
  table: GoalsTable,
  input: {
    userId: string;
    goals: CalculatorGoal[];
    baseRev: BaseRev;
    clientLimit: number;
  },
): Promise<{ result: AccountDocWrite; keptUnseen: boolean }> {
  const { userId, goals, baseRev, clientLimit } = input;
  const plain = async () => ({
    result: await table.write(userId, { goals }, baseRev),
    keptUnseen: false,
  });
  if (clientLimit >= MAX_CALCULATOR_GOALS || baseRev === null) return plain();

  const attempts = baseRev === undefined ? LEGACY_WRITE_ATTEMPTS : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const current = await table.read(userId, "goals");
    if (current.error) {
      return {
        result: { status: "error", error: current.error },
        keptUnseen: false,
      };
    }
    // A stale `baseRev` is refused by the write; nothing to keep.
    if (baseRev !== undefined && current.rev !== baseRev) return plain();

    const stored = parseGoalsState({ goals: current.data }).goals;
    const next = goalsForClientWrite(goals, stored, clientLimit);
    // Compare-and-swap on the revision just read (create-only when no row).
    const result = await table.write(
      userId,
      { goals: next.goals },
      current.rev,
    );
    if (result.status !== "conflict") {
      return { result, keptUnseen: next.keptUnseen };
    }
    if (baseRev !== undefined) return { result, keptUnseen: false };
  }
  return {
    result: {
      status: "error",
      error: new Error("legacy goals write did not commit a new revision"),
    },
    keptUnseen: false,
  };
}
