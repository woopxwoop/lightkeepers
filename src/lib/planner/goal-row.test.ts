import assert from "node:assert/strict";
import { it } from "node:test";
import { createCharacterGoal, createWeaponGoal } from "./calculator-goals.ts";
import { goalRowSummary } from "./goal-row.ts";

const at = (level: number, ascension: number, talent = 1) => ({
  level,
  ascension,
  talents: { normal: talent, skill: talent, burst: talent },
});
const summary = (start: ReturnType<typeof at>, target: ReturnType<typeof at>) =>
  goalRowSummary(createCharacterGoal("Bennett", { start, target }), null);

it("shows the level and talents that change", () => {
  assert.equal(
    summary(at(70, 4, 6), at(90, 6, 9)),
    "Lv 70/70 → 90/90, 6/6/6 → 9/9/9",
  );
});

it("leaves out a level that stays the same", () => {
  assert.equal(summary(at(80, 5, 6), at(80, 5, 8)), "6/6/6 → 8/8/8");
});

it("keeps a level whose cap goes up", () => {
  assert.equal(summary(at(80, 5, 6), at(80, 6, 6)), "Lv 80/80 → 80/90");
});

it("shows the current level when nothing changes", () => {
  assert.equal(summary(at(80, 5, 6), at(80, 5, 6)), "Lv 80/80");
  const weapon = createWeaponGoal(1, {
    start: { level: 90, ascension: 6 },
    target: { level: 90, ascension: 6 },
  });
  assert.equal(goalRowSummary(weapon, null), "Lv 90/90");
});
