/**
 * Goals start from the level the player's character or weapon has. After a
 * sync or import, bring them up to date with what the game says.
 */

import {
  characterTargetAtLeastStart as highest,
  MAX_LEVEL,
  weaponTargetAtLeastStart,
} from "#lib/planner/upgrade-costs.js";
import {
  progressToCharacterStart,
  rosterProgressForNameId,
} from "#lib/roster/roster-progress.js";
import type { CharacterOwned, InventoryWeapon } from "#lib/definitions.js";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
  WeaponCalculatorGoal,
} from "#lib/types/calculator-goals.js";
import type { CharacterUpgradeConfig } from "#lib/types/upgrade-costs.js";
import { foldGoodKey } from "#lib/utils.js";

const same = (a: CharacterUpgradeConfig, b: CharacterUpgradeConfig) =>
  JSON.stringify(highest(a, a)) === JSON.stringify(highest(b, b));

/** Nothing left to raise. */
export function goalReached(goal: CalculatorGoal): boolean {
  if (goal.start.level < goal.target.level) return false;
  if (goal.start.ascension < goal.target.ascension) return false;
  if (goal.kind === "weapon") return true;
  const { start, target } = goal;
  return same(highest(start, target), start);
}

/** The weapons in the bag, and the catalog that names the goals' weapons. */
export type WeaponsForGoals = {
  bag: readonly Pick<InventoryWeapon, "key" | "level" | "ascension">[];
  catalog: readonly { id: number; name: string }[];
};

/** Orders weapon levels: 80 before its ascension comes before 80 after it. */
const step = (at: { level: number; ascension: number }) =>
  at.level * 10 + at.ascension;

/**
 * Both have a level or ascension to raise in common, so they can't be steps of
 * one copy. A reached goal has nothing to raise, so it is never in the way.
 */
const overlap = (a: WeaponCalculatorGoal, b: WeaponCalculatorGoal) =>
  Math.max(step(a.start), step(b.start)) < Math.min(end(a), end(b));

/** A saved target may be below its start; the planner costs it from there. */
const end = (goal: WeaponCalculatorGoal) =>
  step(weaponTargetAtLeastStart(goal.start, goal.target));

/**
 * The copy a weapon goal is about, or null when that isn't certain: only with
 * exactly one copy, and no second goal for the same levels.
 *
 * The planner starts a goal at level 1 when the player's copy is level 90,
 * since it must be for another copy. That goal is left alone.
 */
function copyForGoal(
  goal: WeaponCalculatorGoal,
  goals: readonly CalculatorGoal[],
  { bag, catalog }: WeaponsForGoals,
) {
  const name = catalog.find((weapon) => weapon.id === goal.weapon_id)?.name;
  if (!name) return null;
  const key = foldGoodKey(name);
  const [copy, another] = bag.filter((w) => foldGoodKey(w.key) === key);
  if (!copy || another) return null;
  const { level, ascension } = goal.start;
  if (copy.level >= MAX_LEVEL && level === 1 && ascension === 0) return null;
  const contested = goals.some(
    (other) =>
      other.kind === "weapon" &&
      other.id !== goal.id &&
      other.weapon_id === goal.weapon_id &&
      overlap(goal, other),
  );
  return contested ? null : copy;
}

/**
 * The goals once the roster's levels are known: each start moves up, and so
 * does any part of the target already passed. Reached goals stay until the
 * player clears them in the planner. Without `weapons`, weapon goals stay as
 * they are.
 *
 * Starts only go up: a second goal for the same character (80 → 90 after
 * 70 → 80) keeps its own start, and an older file can't undo progress.
 * Returns `state` itself when nothing changed.
 */
export function goalsAfterRoster(
  state: CalculatorGoalsState,
  roster: readonly Pick<CharacterOwned, "name_id" | "isOwned" | "progress">[],
  weapons: WeaponsForGoals | null,
): CalculatorGoalsState {
  let changed = false;
  const rows = [...roster];
  const goals = state.goals.map((goal) => {
    if (goal.kind === "weapon") {
      const copy = weapons && copyForGoal(goal, state.goals, weapons);
      if (!copy) return goal;
      const start = weaponTargetAtLeastStart(goal.start, copy);
      if (
        start.level === goal.start.level &&
        start.ascension === goal.start.ascension
      )
        return goal;
      changed = true;
      const target = weaponTargetAtLeastStart(start, goal.target);
      return { ...goal, start, target };
    }
    const progress = rosterProgressForNameId(rows, goal.name_id);
    if (!progress) return goal;
    const start = highest(goal.start, progressToCharacterStart(progress));
    if (same(start, goal.start)) return goal;
    changed = true;
    return { ...goal, start, target: highest(goal.target, start) };
  });
  return changed ? { ...state, goals } : state;
}
