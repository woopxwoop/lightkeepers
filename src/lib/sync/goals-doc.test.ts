/**
 * Goals merge: the most recent change wins, per goal (the save now = latest).
 *
 * Run: pnpm exec tsx --test src/lib/sync/goals-doc.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_CALCULATOR_GOALS,
  parseGoalsState,
} from "../planner/calculator-goals.ts";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
} from "../types/calculator-goals.ts";
import { goalsDocSpec, mergeGoals } from "./goals-doc.ts";

const goal = (id: string, name_id = "Furina"): CalculatorGoal =>
  parseGoalsState({ goals: [{ id, kind: "character", name_id }] }).goals[0];

/** A visible edit: starring the goal. */
const edited = (g: CalculatorGoal): CalculatorGoal => ({ ...g, starred: true });

const list = (
  goals: CalculatorGoal[],
  selectedId: string | null = null,
): CalculatorGoalsState => parseGoalsState({ goals, selectedId });

function merged(
  base: CalculatorGoalsState | null,
  local: CalculatorGoalsState,
  remote: CalculatorGoalsState,
): CalculatorGoalsState {
  const result = mergeGoals(base, local, remote);
  assert.notEqual(result, "ask");
  return result as CalculatorGoalsState;
}

const ids = (state: CalculatorGoalsState) => state.goals.map((g) => g.id);

describe("mergeGoals", () => {
  const a = goal("a", "Furina");
  const b = goal("b", "Neuvillette");
  const c = goal("c", "Nahida");

  it("keeps changes each side made to different goals", () => {
    const base = list([a, b]);
    const result = merged(base, list([edited(a), b]), list([a, edited(b)]));
    assert.deepEqual(result.goals, [edited(a), edited(b)]);
  });

  it("keeps additions from both sides, local order first", () => {
    const base = list([a]);
    const result = merged(base, list([a, b]), list([a, c]));
    assert.deepEqual(ids(result), ["a", "b", "c"]);
  });

  it("the save now wins when both sides edited the same goal", () => {
    const mine = edited(a); // starred here
    const theirs = goal("a", "Nahida"); // character changed on the other device
    const result = merged(list([a]), list([mine]), list([theirs]));
    assert.deepEqual(result.goals, [mine]);
  });

  it("combines edits to different parts of the same goal", () => {
    const at = (level: number, ascension: number) => ({
      level,
      ascension,
      talents: { normal: 1, skill: 1, burst: 1 },
    });
    const base = { ...a, start: at(70, 4), target: at(80, 5) } as typeof a;
    // An upload raised it to 90 meanwhile.
    const raised = { ...base, start: at(90, 6), target: at(90, 6) } as typeof a;

    const starred = merged(list([base]), list([edited(base)]), list([raised]));
    assert.deepEqual(starred.goals, [edited(raised)]);

    // A target picked here that the new level has passed moves up to it.
    const lower = { ...base, target: at(85, 6) } as typeof a;
    const retargeted = merged(list([base]), list([lower]), list([raised]));
    assert.deepEqual(retargeted.goals, [raised]);

    // A start set here by hand is the latest change.
    const byHand = { ...base, start: at(75, 5) } as typeof a;
    const mine = merged(list([base]), list([byHand]), list([raised]));
    assert.equal(mine.goals[0]?.start.level, 75);

    // Taking the star off here counts as a change too.
    const off = merged(
      list([edited(base)]),
      list([base]),
      list([edited(raised)]),
    );
    assert.deepEqual(off.goals, [raised]);

    // Another character here: the old one's levels don't apply.
    const swapped = { ...b, id: "a" };
    assert.deepEqual(
      merged(list([base]), list([swapped]), list([raised])).goals,
      [swapped],
    );
  });

  it("a removal on one side wins when the other side left the goal alone", () => {
    const base = list([a, b]);
    assert.deepEqual(ids(merged(base, list([a]), list([a, b]))), ["a"]);
    assert.deepEqual(ids(merged(base, list([a, b]), list([a]))), ["a"]);
  });

  it("removed here, edited there → stays removed (the save now is latest)", () => {
    const base = list([a, b]);
    const result = merged(base, list([a]), list([a, edited(b)]));
    assert.deepEqual(ids(result), ["a"]);
  });

  it("edited here, removed there → kept (the save now is latest)", () => {
    const base = list([a, b]);
    const result = merged(base, list([a, edited(b)]), list([a]));
    assert.deepEqual(result.goals, [a, edited(b)]);
  });

  it("with no base, takes the union and local wins on shared ids", () => {
    const result = merged(null, list([edited(a), b]), list([a, c]));
    assert.deepEqual(result.goals, [edited(a), b, c]);
  });

  it("keeps both additions when they fit the cap", () => {
    const baseGoals = Array.from({ length: MAX_CALCULATOR_GOALS - 2 }, (_, i) =>
      goal(`b${i}`),
    );
    const result = merged(
      list(baseGoals),
      list([...baseGoals, goal("local")]),
      list([...baseGoals, goal("remote")]),
    );
    assert.equal(result.goals.length, MAX_CALCULATOR_GOALS);
    assert.deepEqual(ids(result).slice(-2), ["local", "remote"]);
  });

  it("does not let Save answer an over-cap question", () => {
    assert.equal(goalsDocSpec.saveAnswersAsk, false);
  });

  it("asks instead of dropping additions that would pass the cap", () => {
    const baseGoals = Array.from({ length: MAX_CALCULATOR_GOALS - 1 }, (_, i) =>
      goal(`b${i}`),
    );
    const result = mergeGoals(
      list(baseGoals),
      list([...baseGoals, goal("local")]),
      list([...baseGoals, goal("remote")]),
    );
    assert.equal(result, "ask");
  });

  it("keeps the local selection", () => {
    const base = list([a, b]);
    const result = merged(base, list([a, b], "b"), list([a, b], "a"));
    assert.equal(result.selectedId, "b");
  });
});
