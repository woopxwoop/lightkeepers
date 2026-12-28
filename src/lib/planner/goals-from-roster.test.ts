import assert from "node:assert/strict";
import { it } from "node:test";
import type { CharacterOwned } from "../definitions.ts";
import { createCharacterGoal, createWeaponGoal } from "./calculator-goals.ts";
import { goalReached, goalsAfterRoster } from "./goals-from-roster.ts";

const at = (level: number, ascension: number, talent = 1) => ({
  level,
  ascension,
  talents: { normal: talent, skill: talent, burst: talent },
});
const owned = (name_id: string, progress: ReturnType<typeof at> | null) =>
  ({
    name_id,
    name: name_id,
    isOwned: true,
    progress: progress && { ...progress, constellation: 0, weapon: null },
  }) as CharacterOwned;
const goal = (start: ReturnType<typeof at>, target: ReturnType<typeof at>) =>
  createCharacterGoal("Bennett", { start, target });
const state = (...goals: ReturnType<typeof goal>[]) => ({
  version: 1 as const,
  goals,
  selectedId: null,
});

it("moves the start to the roster's level and keeps the target", () => {
  const next = goalsAfterRoster(
    state(goal(at(1, 0), at(90, 6, 9))),
    [owned("Bennett", at(80, 5, 6))],
    null,
  );
  assert.deepEqual(next.goals[0]?.start, at(80, 5, 6));
  assert.deepEqual(next.goals[0]?.target, at(90, 6, 9));
});

it("only goes up, so stepped goals and older files are safe", () => {
  const steps = state(
    goal(at(70, 4), at(80, 5)),
    goal(at(80, 5), at(90, 6, 8)),
  );
  const next = goalsAfterRoster(steps, [owned("Bennett", at(75, 5))], null);
  assert.equal(next.goals[0]?.start.level, 75);
  assert.equal(next.goals[1], steps.goals[1]);
  assert.equal(
    goalsAfterRoster(next, [owned("Bennett", at(20, 1))], null),
    next,
  );
});

it("a target passed in part moves up, and the rest stays to do", () => {
  const next = goalsAfterRoster(
    state(goal(at(70, 4), at(80, 5, 6))),
    [owned("Bennett", at(90, 6, 2))],
    null,
  );
  assert.deepEqual(next.goals[0]?.start, at(90, 6, 2));
  assert.deepEqual(next.goals[0]?.target, at(90, 6, 6));
});

it("a goal is reached only when every part is", () => {
  const before = state(
    goal(at(70, 4), at(80, 5, 2)),
    goal(at(80, 5, 2), at(90, 6, 8)),
  );
  const roster = [owned("Bennett", at(80, 5, 2))];
  const after = goalsAfterRoster(before, roster, null);
  assert.deepEqual(after.goals.map(goalReached), [true, false]);
  assert.equal(goalReached(goal(at(90, 6, 1), at(90, 6, 8))), false);

  const weapon = (level: number, ascension: number) =>
    createWeaponGoal(11401, {
      start: { level, ascension },
      target: { level: 90, ascension: 6 },
    });
  assert.equal(goalReached(weapon(90, 6)), true);
  assert.equal(goalReached(weapon(80, 6)), false);
});

it("leaves goals it has no levels for, and weapon goals without a bag", () => {
  const mixed = {
    ...state(goal(at(1, 0), at(90, 6))),
    goals: [
      goal(at(1, 0), at(90, 6)),
      createWeaponGoal(11401),
      createCharacterGoal("Xiao"),
    ],
  };
  assert.equal(goalsAfterRoster(mixed, [owned("Bennett", null)], null), mixed);
});

it("finds the Traveler behind an element goal", () => {
  const next = goalsAfterRoster(
    { ...state(), goals: [createCharacterGoal("PlayerBoy-Pyro")] },
    [owned("PlayerBoy", at(80, 5, 9))],
    null,
  );
  const first = next.goals[0];
  assert.deepEqual(first?.start, at(80, 5));
});
