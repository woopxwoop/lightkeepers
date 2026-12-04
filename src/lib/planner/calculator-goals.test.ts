import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LEGACY_MAX_CALCULATOR_GOALS,
  MAX_CALCULATOR_GOALS,
  MAX_GOAL_ID_LENGTH,
  keepGoalsPastClientLimit,
  addCharacterResult,
  addWeaponResult,
  addAggregate,
  aggregateGoalCosts,
  appendGoal,
  applyCloudGoals,
  createCharacterGoal,
  createWeaponGoal,
  emptyAggregate,
  emptyGoalsState,
  moveGoal,
  parseGoalsState,
  removeGoal,
  replaceGoal,
  starredGoals,
  toggleGoalStarred,
} from "./calculator-goals.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";

describe("calculator goals", () => {
  it("parseGoalsState drops invalid entries and caps selection", () => {
    const state = parseGoalsState({
      version: 1,
      selectedId: "keep",
      goals: [
        {
          id: "keep",
          kind: "character",
          name_id: "Hutao",
          start: {
            level: 1,
            ascension: 0,
            talents: { normal: 1, skill: 1, burst: 1 },
          },
          target: {
            level: 90,
            ascension: 6,
            talents: { normal: 9, skill: 9, burst: 9 },
          },
        },
        { id: "bad", kind: "character" },
        {
          id: "w1",
          kind: "weapon",
          weapon_id: 14501,
          start: { level: 1, ascension: 0 },
          target: { level: 90, ascension: 6 },
        },
        {
          id: "w-string",
          kind: "weapon",
          weapon_id: "14502",
          start: { level: 1, ascension: 0 },
          target: { level: 90, ascension: 6 },
        },
        {
          id: "w-neg",
          kind: "weapon",
          weapon_id: -1,
          start: { level: 1, ascension: 0 },
          target: { level: 90, ascension: 6 },
        },
        {
          id: "w-zero",
          kind: "weapon",
          weapon_id: 0,
          start: { level: 1, ascension: 0 },
          target: { level: 90, ascension: 6 },
        },
        {
          id: "w-frac",
          kind: "weapon",
          weapon_id: 14.5,
          start: { level: 1, ascension: 0 },
          target: { level: 90, ascension: 6 },
        },
        {
          id: "a".repeat(MAX_GOAL_ID_LENGTH + 1),
          kind: "character",
          name_id: "Xingqiu",
          start: {
            level: 1,
            ascension: 0,
            talents: { normal: 1, skill: 1, burst: 1 },
          },
          target: {
            level: 90,
            ascension: 6,
            talents: { normal: 9, skill: 9, burst: 9 },
          },
        },
        {
          id: "keep",
          kind: "character",
          name_id: "Xingqiu",
          start: {
            level: 1,
            ascension: 0,
            talents: { normal: 1, skill: 1, burst: 1 },
          },
          target: {
            level: 90,
            ascension: 6,
            talents: { normal: 9, skill: 9, burst: 9 },
          },
        },
      ],
    });
    assert.equal(state.goals.length, 3);
    assert.equal(state.selectedId, "keep");
    assert.equal(state.goals[1]?.kind, "weapon");
    assert.equal(state.goals[2]?.kind, "weapon");
    if (state.goals[2]?.kind === "weapon") {
      assert.equal(state.goals[2].weapon_id, 14502);
    }
  });

  it("applyCloudGoals keeps local selectedId when still present", () => {
    const local = parseGoalsState({
      goals: [createCharacterGoal("Hutao", { id: "a" })],
      selectedId: "a",
    });
    const cloud = [
      createCharacterGoal("Xingqiu", { id: "b" }),
      createCharacterGoal("Hutao", { id: "a" }),
    ];
    const next = applyCloudGoals(local, cloud);
    assert.equal(next.goals.length, 2);
    assert.equal(next.selectedId, "a");
  });

  it("applyCloudGoals falls back when selectedId missing in cloud", () => {
    const local = parseGoalsState({
      goals: [createCharacterGoal("Hutao", { id: "a" })],
      selectedId: "a",
    });
    const cloud = [createWeaponGoal(14501, { id: "w" })];
    const next = applyCloudGoals(local, cloud);
    assert.equal(next.selectedId, "w");
  });

  it("append / replace / remove maintain selectedId", () => {
    let state = emptyGoalsState();
    const g1 = createCharacterGoal("Hutao", { id: "a" });
    const g2 = createWeaponGoal(14501, { id: "b" });
    state = appendGoal(state, g1);
    assert.equal(state.selectedId, "a");
    state = appendGoal(state, g2);
    assert.equal(state.selectedId, "b");
    state = replaceGoal(state, {
      ...g2,
      target: { level: 70, ascension: 4 },
    });
    assert.equal(state.goals[1]?.kind, "weapon");
    if (state.goals[1]?.kind === "weapon") {
      assert.equal(state.goals[1].target.level, 70);
    }
    state = removeGoal(state, "b");
    assert.equal(state.goals.length, 1);
    assert.equal(state.selectedId, "a");
  });

  it("moveGoal reorders and ignores invalid indices", () => {
    let state = emptyGoalsState();
    state = appendGoal(state, createCharacterGoal("Hutao", { id: "a" }));
    state = appendGoal(state, createWeaponGoal(14501, { id: "b" }));
    state = appendGoal(state, createCharacterGoal("Xingqiu", { id: "c" }));
    state = moveGoal(state, 2, 0);
    assert.deepEqual(
      state.goals.map((g) => g.id),
      ["c", "a", "b"],
    );
    assert.equal(state.selectedId, "c");
    const same = moveGoal(state, 1, 1);
    assert.equal(same, state);
    assert.deepEqual(
      moveGoal(state, -1, 0).goals.map((g) => g.id),
      ["c", "a", "b"],
    );
    // Last-row ArrowDown uses onReorder(index, index + 1) → toIndex === length.
    assert.deepEqual(
      moveGoal(state, 2, 3).goals.map((g) => g.id),
      ["c", "a", "b"],
    );
  });

  it("append respects max goals", () => {
    let state = emptyGoalsState();
    for (let i = 0; i < MAX_CALCULATOR_GOALS; i++) {
      state = appendGoal(state, createCharacterGoal("Hutao", { id: `g${i}` }));
    }
    const before = state.goals.length;
    state = appendGoal(state, createCharacterGoal("Hutao", { id: "overflow" }));
    assert.equal(state.goals.length, before);
    assert.equal(state.goals.length, MAX_CALCULATOR_GOALS);
  });

  it("aggregates character and weapon EXP separately", () => {
    const agg = emptyAggregate();
    addCharacterResult(agg, { mora: 10, exp: 100, materials: { "1": 2 } });
    addWeaponResult(agg, { mora: 5, exp: 50, materials: { "1": 3, "2": 1 } });
    assert.equal(agg.mora, 15);
    assert.equal(agg.characterExp, 100);
    assert.equal(agg.weaponExp, 50);
    assert.deepEqual(agg.materials, { "1": 5, "2": 1 });
  });

  it("addAggregate merges mora, EXP pools, and materials", () => {
    const into = emptyAggregate();
    addAggregate(into, {
      mora: 10,
      characterExp: 100,
      weaponExp: 0,
      materials: { "1": 2 },
    });
    addAggregate(into, {
      mora: 5,
      characterExp: 0,
      weaponExp: 50,
      materials: { "1": 1, "2": 3 },
    });
    assert.equal(into.mora, 15);
    assert.equal(into.characterExp, 100);
    assert.equal(into.weaponExp, 50);
    assert.deepEqual(into.materials, { "1": 3, "2": 3 });
  });

  it("aggregateGoalCosts skips missing catalog rows", () => {
    const catalog: UpgradeCostsCatalog = {
      characters: [],
      weapons: [],
      materials: {},
      curves: {
        avatarLevelExp: [],
        weaponLevelExpByRarity: {},
        avatarExpItems: [],
        weaponExpItems: [],
      },
    };
    assert.deepEqual(
      aggregateGoalCosts(
        [
          createCharacterGoal("Missing", { id: "c" }),
          createWeaponGoal(999, { id: "w" }),
        ],
        catalog,
      ),
      emptyAggregate(),
    );
  });

  it("keeps starred flags and filters starredGoals", () => {
    const starred = createCharacterGoal("Hutao", { id: "a", starred: true });
    const plain = createWeaponGoal(14501, { id: "b" });
    const state = parseGoalsState({
      goals: [starred, { ...plain, starred: false }],
      selectedId: "a",
    });
    assert.equal(state.goals[0]?.starred, true);
    assert.equal(state.goals[1]?.starred, undefined);
    assert.deepEqual(
      starredGoals(state.goals).map((g) => g.id),
      ["a"],
    );

    const off = toggleGoalStarred(starred);
    assert.equal(off.starred, undefined);
    const on = toggleGoalStarred(plain);
    assert.equal(on.starred, true);
  });
});

describe("keepGoalsPastClientLimit", () => {
  const goals = (n: number, prefix = "g") =>
    Array.from({ length: n }, (_, i) =>
      createCharacterGoal("Hutao", { id: `${prefix}${i}` }),
    );

  it("keeps stored goals a 64-goal client never saw (goal 65 survives)", () => {
    const stored = goals(LEGACY_MAX_CALCULATOR_GOALS + 6);
    // The old client parsed the first 64, removed one and edited nothing else.
    const sent = stored.slice(1, LEGACY_MAX_CALCULATOR_GOALS);
    const kept = keepGoalsPastClientLimit(
      sent,
      stored,
      LEGACY_MAX_CALCULATOR_GOALS,
    );
    assert.deepEqual(
      kept.map((g) => g.id),
      [...sent, ...stored.slice(LEGACY_MAX_CALCULATOR_GOALS)].map((g) => g.id),
    );
    assert.ok(kept.some((g) => g.id === `g${LEGACY_MAX_CALCULATOR_GOALS}`));
    assert.ok(!kept.some((g) => g.id === "g0"));
  });

  it("does not duplicate a hidden goal the client also sent", () => {
    const stored = goals(LEGACY_MAX_CALCULATOR_GOALS + 1);
    const hidden = stored[LEGACY_MAX_CALCULATOR_GOALS]!;
    const sent = [...stored.slice(0, 3), hidden];
    const kept = keepGoalsPastClientLimit(
      sent,
      stored,
      LEGACY_MAX_CALCULATOR_GOALS,
    );
    assert.equal(kept.filter((g) => g.id === hidden.id).length, 1);
  });

  it("never returns more than the cap", () => {
    const stored = goals(MAX_CALCULATOR_GOALS);
    const sent = goals(LEGACY_MAX_CALCULATOR_GOALS, "new");
    const kept = keepGoalsPastClientLimit(
      sent,
      stored,
      LEGACY_MAX_CALCULATOR_GOALS,
    );
    assert.equal(kept.length, MAX_CALCULATOR_GOALS);
  });
});
