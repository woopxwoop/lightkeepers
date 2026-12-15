/**
 * Unit tests for the crown lines on planner goals.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { crownsByGoal, goalCrowns, goalsNeedCrownData } from "./goal-crowns.ts";
import { plannerTargetFromBuilds } from "./planner-targets.ts";
import type {
  CalculatorGoal,
  CharacterCalculatorGoal,
} from "../types/calculator-goals.ts";
import type { CharacterIndex, TalentSlot } from "../types/investment.ts";

type Talents = [normal: number, skill: number, burst: number];

function goal(
  target: Talents,
  start: Talents = [1, 1, 1],
  name_id = "Furina",
): CharacterCalculatorGoal {
  const config = ([normal, skill, burst]: Talents) => ({
    level: 90,
    ascension: 6,
    talents: { normal, skill, burst },
  });
  return {
    id: name_id,
    kind: "character",
    name_id,
    start: config(start),
    target: config(target),
  };
}

const weaponGoal: CalculatorGoal = {
  id: "w",
  kind: "weapon",
  weapon_id: 11401,
  start: { level: 1, ascension: 0 },
  target: { level: 90, ascension: 6 },
};

/** Live-shaped data: no `tier` on any row, so the built-in cutoffs apply. */
function builds(gains: Record<TalentSlot, number>): CharacterIndex {
  const drop = {
    mean_pct_drop: 10,
    median_pct_drop: 10,
    min_pct_drop: 10,
    max_pct_drop: 10,
  };
  const gain = (pct: number) => ({
    teams: 3,
    mean_pct_gain: pct,
    median_pct_gain: pct,
    min_pct_gain: pct,
    max_pct_gain: pct,
  });
  const priority: TalentSlot[] = ["auto", "skill", "burst"];
  return {
    key: "Furina",
    weapons: [],
    sets: [],
    main_stats: { sands: [], goblet: [], circlet: [] },
    substat_rolls_liquid: { teams: 0, configs: 0, mean: {}, ranked: [] },
    talent_importance: {
      teams: 3,
      auto: drop,
      skill: drop,
      burst: drop,
      priority,
    },
    talent_crown_importance: {
      teams: 3,
      auto: gain(gains.auto),
      skill: gain(gains.skill),
      burst: gain(gains.burst),
      priority,
    },
  };
}

const data = builds({ auto: 0.1, skill: 3.4, burst: 1.5 });

describe("goalCrowns", () => {
  it("explains every 10 the autofill sets, and only those", () => {
    const { talents } = plannerTargetFromBuilds(data, []);
    assert.deepEqual(talents, { normal: 9, skill: 10, burst: 10 });
    const rows = goalCrowns(
      goal([talents.normal, talents.skill, talents.burst]),
      data,
    );
    assert.deepEqual(
      rows.map((r) => [r.label, r.crown.tier, r.crown.gain]),
      [
        ["Skill", "high", 3.4],
        ["Burst", "solid", 1.5],
      ],
    );
  });

  it("leaves out a 10 the data doesn't recommend", () => {
    const rows = goalCrowns(goal([10, 9, 9]), data);
    assert.deepEqual(rows, []);
  });

  it("leaves out a target lowered below 10", () => {
    const rows = goalCrowns(goal([9, 9, 10]), data);
    assert.deepEqual(
      rows.map((r) => r.slot),
      ["burst"],
    );
  });

  it("leaves out talents already crowned", () => {
    const rows = goalCrowns(goal([9, 10, 10], [9, 10, 9]), data);
    assert.deepEqual(
      rows.map((r) => r.slot),
      ["burst"],
    );
  });

  it("is empty without current Builds data", () => {
    const target: Talents = [9, 10, 10];
    assert.deepEqual(goalCrowns(goal(target), null), []);
    assert.deepEqual(
      goalCrowns(goal(target), { ...data, upToDate: false }),
      [],
    );
    assert.deepEqual(goalCrowns(goal(target, [1, 1, 1], "Yae"), data), []);
    assert.deepEqual(goalCrowns(weaponGoal, data), []);
  });
});

describe("goalsNeedCrownData", () => {
  it("asks for data only when a goal raises a talent to 10", () => {
    assert.equal(goalsNeedCrownData([]), false);
    assert.equal(goalsNeedCrownData([weaponGoal, goal([9, 9, 9])]), false);
    assert.equal(goalsNeedCrownData([goal([10, 9, 9], [10, 9, 9])]), false);
    assert.equal(goalsNeedCrownData([goal([9, 10, 9])]), true);
  });
});

describe("crownsByGoal", () => {
  it("keys by goal id and drops goals without a crown", () => {
    const crowned = goal([9, 10, 9]);
    const index = { characters: { Furina: data } };
    const map = crownsByGoal(
      [crowned, weaponGoal, goal([9, 10, 9], [1, 1, 1], "Missing")],
      null,
      index,
    );
    assert.deepEqual([...map.keys()], [crowned.id]);
    assert.equal(crownsByGoal([crowned], null, null).size, 0);
  });
});
