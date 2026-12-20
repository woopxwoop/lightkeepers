/**
 * Character goals start from the level the roster has. After a sync or import,
 * bring them up to date with what the game says.
 */

import {
  progressToCharacterStart,
  rosterProgressForNameId,
} from "#lib/roster/roster-progress.js";
import type { CharacterOwned } from "#lib/definitions.js";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
} from "#lib/types/calculator-goals.js";
import type { CharacterUpgradeConfig } from "#lib/types/upgrade-costs.js";

/** Higher of each part. Two valid level + ascension pairs give a valid one. */
function highest(
  a: CharacterUpgradeConfig,
  b: CharacterUpgradeConfig,
): CharacterUpgradeConfig {
  return {
    level: Math.max(a.level, b.level),
    ascension: Math.max(a.ascension, b.ascension),
    talents: {
      normal: Math.max(a.talents.normal, b.talents.normal),
      skill: Math.max(a.talents.skill, b.talents.skill),
      burst: Math.max(a.talents.burst, b.talents.burst),
    },
  };
}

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

/**
 * The goals once the roster's levels are known: each start moves up, and so
 * does any part of the target already passed. Reached goals stay until the
 * player clears them in the planner.
 *
 * Starts only go up: a second goal for the same character (80 → 90 after
 * 70 → 80) keeps its own start, and an older file can't undo progress.
 * Returns `state` itself when nothing changed.
 */
export function goalsAfterRoster(
  state: CalculatorGoalsState,
  roster: readonly CharacterOwned[],
): CalculatorGoalsState {
  let changed = false;
  const rows = [...roster];
  const goals = state.goals.map((goal) => {
    if (goal.kind !== "character") return goal;
    const progress = rosterProgressForNameId(rows, goal.name_id);
    if (!progress) return goal;
    const start = highest(goal.start, progressToCharacterStart(progress));
    if (same(start, goal.start)) return goal;
    changed = true;
    return { ...goal, start, target: highest(goal.target, start) };
  });
  return changed ? { ...state, goals } : state;
}
