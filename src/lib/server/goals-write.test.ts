/**
 * Goals writes from a client that shows fewer goals than the server stores.
 *
 * Run: pnpm exec tsx --test src/lib/server/goals-write.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCharacterGoal,
  LEGACY_MAX_CALCULATOR_GOALS,
} from "../planner/calculator-goals.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import type { BaseRev } from "./account-doc.ts";
import { writeGoalsFromClient, type GoalsTable } from "./goals-write.ts";

const LEGACY = LEGACY_MAX_CALCULATOR_GOALS;
const goal = (i: number) => createCharacterGoal("Hutao", { id: `g${i}` });
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => goal(from + i));

/**
 * One row with compare-and-swap writes. `beforeWrite` runs once, just
 * before the first write lands (another device saving in between).
 */
function fakeTable(initial: CalculatorGoal[], beforeWrite?: () => void) {
  let goals: CalculatorGoal[] | null = initial;
  let revN = 1;
  const rev = () => (goals === null ? null : `r${revN}`);
  let hook = beforeWrite;
  const table: GoalsTable = {
    async read() {
      return { data: goals, rev: rev(), error: null };
    },
    async write(_userId, columns, baseRev: BaseRev) {
      const run = hook;
      hook = undefined;
      run?.();
      if (baseRev !== undefined && baseRev !== rev()) {
        return { status: "conflict" };
      }
      goals = columns.goals as CalculatorGoal[];
      revN += 1;
      return { status: "written", rev: rev()! };
    },
  };
  return {
    table,
    ids: () => goals?.map((g) => g.id) ?? [],
    set(next: CalculatorGoal[]) {
      goals = next;
      revN += 1;
    },
  };
}

describe("writeGoalsFromClient", () => {
  it("a legacy write keeps goals past the client's limit", async () => {
    const server = fakeTable(range(0, 70));
    const out = await writeGoalsFromClient(server.table, {
      userId: "u",
      goals: range(1, LEGACY),
      baseRev: undefined,
      clientLimit: LEGACY,
    });
    assert.equal(out.result.status, "written");
    assert.equal(out.keptUnseen, true);
    assert.deepEqual(
      server.ids(),
      [...range(1, LEGACY), ...range(LEGACY, 70)].map((g) => g.id),
    );
  });

  it("a legacy write that loses a race keeps goals from the newer copy", async () => {
    const server = fakeTable(range(0, 70), () => {
      // Another device adds g70..g74 after the first read.
      server.set(range(0, 75));
    });
    const out = await writeGoalsFromClient(server.table, {
      userId: "u",
      goals: range(0, LEGACY),
      baseRev: undefined,
      clientLimit: LEGACY,
    });
    assert.equal(out.result.status, "written");
    assert.equal(out.keptUnseen, true);
    assert.deepEqual(
      server.ids(),
      range(0, 75).map((g) => g.id),
      "the other device's goals survive the retry",
    );
  });

  it("a stale baseRev is still a conflict", async () => {
    const server = fakeTable(range(0, 70), () => server.set(range(0, 71)));
    const out = await writeGoalsFromClient(server.table, {
      userId: "u",
      goals: range(0, LEGACY),
      baseRev: "r1",
      clientLimit: LEGACY,
    });
    assert.equal(out.result.status, "conflict");
    assert.equal(out.keptUnseen, false);
    assert.equal(server.ids().length, 71);
  });

  it("a full-limit client writes exactly what it sent", async () => {
    const server = fakeTable(range(0, 70));
    const out = await writeGoalsFromClient(server.table, {
      userId: "u",
      goals: range(0, 3),
      baseRev: "r1",
      clientLimit: 100,
    });
    assert.equal(out.result.status, "written");
    assert.equal(out.keptUnseen, false);
    assert.equal(server.ids().length, 3);
  });
});
