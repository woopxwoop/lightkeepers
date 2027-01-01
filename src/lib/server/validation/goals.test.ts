import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  requireGoalEdit,
  requireSyncGoalNeeds,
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
    requireSyncGoalScope(new URLSearchParams("v=1&scope=goal&goal=a%2Bb")),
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

it("sends what each goal needs only when asked", () => {
  const needs = (query: string) =>
    requireSyncGoalNeeds(new URLSearchParams(query));
  assert.equal(needs("scope=all"), false);
  assert.equal(needs("scope=all&needs=1"), true);
  for (const query of ["needs=", "needs=0", "needs=true"])
    assert.throws(() => needs(query), isBadRequest);
});

describe("requireGoalEdit", () => {
  const levels = { level: 90, ascension: 6 };
  const talents = { normal: 1, skill: 9, burst: 10 };

  it("accepts one change at a time", () => {
    const full = { ...levels, talents };
    for (const body of [
      { edit: "audit", ids: ["Hutao", "Unknown"] },
      { edit: "add", id: "a", kind: "character", item: "Hutao" },
      { edit: "add", id: "a", kind: "weapon", item: "13501" },
      { edit: "star", id: "a", starred: false },
      { edit: "remove", id: "a" },
    ]) {
      assert.deepEqual(requireGoalEdit(body), body);
    }
    for (const [target, kind] of [
      [levels, "weapon"],
      [full, "character"],
    ] as const) {
      assert.deepEqual(requireGoalEdit({ edit: "target", id: "a", target }), {
        edit: "target",
        id: "a",
        kind,
        target,
      });
    }
  });

  it("refuses anything else", () => {
    const long = "x".repeat(MAX_GOAL_ID_LENGTH + 1);
    for (const body of [
      {},
      { edit: "audit", ids: [] },
      { edit: "audit", ids: ["A"], id: "a" },
      { edit: "audit", ids: [1] },
      { edit: "audit", ids: ["x".repeat(65)] },
      { edit: "audit", ids: Array(257).fill("A") },
      { edit: "clear", id: "a" },
      { edit: "remove" },
      { edit: "remove", id: "" },
      { edit: "remove", id: " " },
      { edit: "remove", id: 1 },
      { edit: "remove", id: long },
      { edit: "remove", id: "a", goals: [] },
      { edit: "star", id: "a" },
      { edit: "star", id: "a", starred: 1 },
      { edit: "target", id: "a" },
      { edit: "target", id: "a", target: null },
      { edit: "target", id: "a", target: { level: 91, ascension: 6 } },
      { edit: "target", id: "a", target: { ...levels, talents: null } },
      { edit: "target", id: "a", target: { ...levels, start: levels } },
      { edit: "add", id: "a", kind: "team", item: "Hutao" },
      { edit: "add", id: "a", kind: "character" },
      { edit: "add", id: "a", kind: "weapon", item: 13501 },
    ]) {
      assert.throws(() => requireGoalEdit(body), isBadRequest, String(body));
    }
  });
});
