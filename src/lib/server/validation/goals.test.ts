import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  requireSyncGoalScope,
  requireCalculatorGoals,
  requireClientGoalLimit,
} from "./goals.ts";
import {
  LEGACY_MAX_CALCULATOR_GOALS,
  MAX_CALCULATOR_GOALS,
  MAX_GOAL_ID_LENGTH,
} from "../../planner/calculator-goals.ts";
import {
  createCharacterGoal,
  createWeaponGoal,
} from "../../planner/calculator-goals.ts";
import { MAX_TALENT } from "../../planner/upgrade-costs.ts";

const isBadRequest = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  "status" in value &&
  value.status === 400;

describe("calculator goals request validation", () => {
  it("validates calculator goals and rejects extras / duplicates", () => {
    const char = createCharacterGoal("Hutao", { id: "a" });
    const weapon = createWeaponGoal(14501, { id: "b" });
    assert.deepEqual(requireCalculatorGoals([char, weapon]), [char, weapon]);

    assert.throws(() => requireCalculatorGoals(null), isBadRequest);
    assert.throws(
      () => requireCalculatorGoals([{ ...char, extra: true }]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          char,
          createCharacterGoal("Xingqiu", { id: "a" }),
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals(
          Array.from({ length: MAX_CALCULATOR_GOALS + 1 }, (_, i) =>
            createCharacterGoal("Hutao", { id: `g${i}` }),
          ),
        ),
      isBadRequest,
    );

    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            id: "a",
            kind: "character",
            name_id: "Hutao",
            start: char.start,
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            start: { ...char.start, level: 80.5 },
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            start: { ...char.start, ascension: 1.5 },
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            start: {
              ...char.start,
              talents: { ...char.start.talents, normal: MAX_TALENT + 1 },
            },
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            start: {
              level: char.start.level,
              ascension: char.start.ascension,
            },
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            start: {
              ...char.start,
              talents: { ...char.start.talents, skill: "9" },
            },
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            id: "w0",
            kind: "weapon",
            weapon_id: 0,
            start: weapon.start,
            target: weapon.target,
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            id: "w-neg",
            kind: "weapon",
            weapon_id: -3,
            start: weapon.start,
            target: weapon.target,
          },
        ]),
      isBadRequest,
    );
    assert.throws(
      () =>
        requireCalculatorGoals([
          {
            ...char,
            id: "x".repeat(MAX_GOAL_ID_LENGTH + 1),
          },
        ]),
      isBadRequest,
    );

    const starred = createCharacterGoal("Hutao", { id: "s", starred: true });
    assert.deepEqual(requireCalculatorGoals([starred]), [starred]);
    assert.deepEqual(requireCalculatorGoals([{ ...char, starred: false }]), [
      char,
    ]);
    assert.throws(
      () => requireCalculatorGoals([{ ...char, starred: "yes" }]),
      isBadRequest,
    );
  });
});

describe("requireClientGoalLimit", () => {
  it("treats a missing limit as a client from before the cap was raised", () => {
    assert.equal(
      requireClientGoalLimit(undefined),
      LEGACY_MAX_CALCULATOR_GOALS,
    );
    assert.equal(
      requireClientGoalLimit(MAX_CALCULATOR_GOALS),
      MAX_CALCULATOR_GOALS,
    );
    assert.throws(() => requireClientGoalLimit(0), isBadRequest);
    assert.throws(
      () => requireClientGoalLimit(MAX_CALCULATOR_GOALS + 1),
      isBadRequest,
    );
    assert.throws(() => requireClientGoalLimit("100"), isBadRequest);
  });
});

it("validates the companion goal scope and preserves opaque ids", () => {
  for (const query of ["", "scope=starred", "scope=all"]) {
    const params = new URLSearchParams(query);
    assert.deepEqual(requireSyncGoalScope(params), {
      scope: params.get("scope") ?? "starred",
    });
  }
  assert.deepEqual(
    requireSyncGoalScope(new URLSearchParams("scope=goal&goal=a%2Bb")),
    { scope: "goal", goal: "a+b" },
  );
  for (const query of [
    "scope=",
    "scope=selected",
    "scope=goal",
    "scope=goal&goal=",
    "scope=goal&goal=+",
  ]) {
    assert.throws(
      () => requireSyncGoalScope(new URLSearchParams(query)),
      isBadRequest,
    );
  }
});
