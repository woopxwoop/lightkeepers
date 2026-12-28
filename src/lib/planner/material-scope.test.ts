import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import { createWeaponGoal, toggleGoalStarred } from "./calculator-goals.ts";
import {
  currentScope,
  scopedGoals,
  shownGoal,
  toggleGoalScope,
  type MaterialScope,
} from "./material-scope.ts";

const ids = (goals: CalculatorGoal[]) => goals.map((goal) => goal.id);

it("picking a goal shows only it, and picking it again shows every goal", () => {
  const goals = ["a", "b"].map((id) => createWeaponGoal(1, { id }));
  let scope = toggleGoalScope("starred", "b");
  assert.deepEqual(ids(scopedGoals(scope, goals)), ["b"]);
  scope = toggleGoalScope(scope, "a");
  assert.deepEqual(ids(scopedGoals(scope, goals)), ["a"]);
  assert.equal(toggleGoalScope(scope, "a"), "all");
});

// Rule: one goal is shown from the moment it is picked until it is picked
// again, another scope is chosen or it leaves the list, and never after that.
it("follows the picked goal through any edits, and never brings it back", () => {
  for (let seed = 0; seed < 500; seed++) {
    const { int: pick } = prng(seed);
    let goals: CalculatorGoal[] = Array.from({ length: 1 + pick(5) }, (_, i) =>
      createWeaponGoal(1, { id: `g${i}` }),
    );
    let removed: CalculatorGoal[] = [];
    let scope: MaterialScope = "all";
    let expected = "all";
    for (let step = 0; step < 30; step++) {
      const at = pick(goals.length);
      const goal = goals[at];
      const action = pick(6);
      if (action === 0 && goal) {
        scope = toggleGoalScope(scope, goal.id);
        expected = expected === goal.id ? "all" : goal.id;
      } else if (action === 1) {
        expected = pick(2) ? "all" : "starred";
        scope = expected as "all" | "starred";
      } else if (action === 2 && goal) {
        goals = goals.toSpliced(at, 1);
        removed.push(goal);
        if (expected === goal.id) expected = "all";
      } else if (action === 3) {
        goals = [...goals, ...removed];
        removed = [];
      } else if (action === 4 && goal) {
        goals = goals.with(at, toggleGoalStarred(goal));
      } else {
        goals = goals.toReversed();
      }

      // Right at once, before the page has stored the new scope.
      const want = goals.filter(
        (each) =>
          expected === "all" ||
          (expected === "starred" ? each.starred : each.id === expected),
      );
      const where = `seed ${seed}, step ${step}`;
      assert.deepEqual(ids(scopedGoals(scope, goals)), ids(want), where);
      scope = currentScope(scope, goals);
      assert.deepEqual(ids(scopedGoals(scope, goals)), ids(want), where);
      assert.equal(
        shownGoal(scope, goals)?.id ?? null,
        expected.startsWith("g") ? expected : null,
        where,
      );
    }
  }
});
