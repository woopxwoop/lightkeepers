/**
 * The crowns still open on a character goal, with what each one is worth.
 *
 * A crown shows until the character has it, whatever the goal's target says:
 * an optional one is the player's call, and a target lowered by hand is too.
 */

import { TALENT_SLOT_LABELS } from "#lib/characters/character-builds.js";
import {
  openCrown,
  type TalentCrown,
} from "#lib/investment/upgrade-priority.js";
import { simKeyForCatalogCharacter } from "#lib/planner/planner-goal-edits.js";
import { MAX_TALENT } from "#lib/planner/upgrade-costs.js";
import { isStaleBuildSummary } from "#lib/roster/stale-build-summary.js";
import type {
  CalculatorGoal,
  CharacterCalculatorGoal,
} from "#lib/types/calculator-goals.js";
import type {
  CharacterIndex,
  CharacterIndexFile,
  TalentSlot,
} from "#lib/types/investment.js";
import type {
  CharacterUpgradeConfig,
  UpgradeCostsCatalog,
} from "#lib/types/upgrade-costs.js";

export type GoalCrown = {
  slot: TalentSlot;
  /** Talent name, in the same words as the Builds tab. */
  label: string;
  crown: TalentCrown;
};

const GOAL_TALENTS: readonly {
  key: keyof CharacterUpgradeConfig["talents"];
  slot: TalentSlot;
}[] = [
  { key: "normal", slot: "auto" },
  { key: "skill", slot: "skill" },
  { key: "burst", slot: "burst" },
];

function uncrownedTalents(goal: CharacterCalculatorGoal) {
  return GOAL_TALENTS.filter(({ key }) => goal.start.talents[key] < MAX_TALENT);
}

/** Whether any goal has an uncrowned talent, so Builds data is worth loading. */
export function goalsNeedCrownData(goals: readonly CalculatorGoal[]): boolean {
  return goals.some(
    (goal) => goal.kind === "character" && uncrownedTalents(goal).length > 0,
  );
}

/** Open crowns for one goal, in talent order. */
export function goalCrowns(
  goal: CalculatorGoal,
  builds: CharacterIndex | null | undefined,
): GoalCrown[] {
  if (goal.kind !== "character") return [];
  // Target autofill ignores outdated summaries, and so does this.
  if (isStaleBuildSummary(goal.name_id) || builds?.upToDate === false) {
    return [];
  }
  return uncrownedTalents(goal).flatMap(({ key, slot }) => {
    const crown = openCrown(builds, slot, goal.start.talents[key]);
    return crown ? [{ slot, label: TALENT_SLOT_LABELS[slot], crown }] : [];
  });
}

/** Open crowns by goal id; goals without one are left out. */
export function crownsByGoal(
  goals: readonly CalculatorGoal[],
  catalog: UpgradeCostsCatalog | null,
  index: CharacterIndexFile | null,
): Map<string, GoalCrown[]> {
  const out = new Map<string, GoalCrown[]>();
  if (!index) return out;
  for (const goal of goals) {
    if (goal.kind !== "character") continue;
    const key = simKeyForCatalogCharacter(catalog, goal.name_id);
    const crowns = goalCrowns(goal, index.characters[key]);
    if (crowns.length > 0) out.set(goal.id, crowns);
  }
  return out;
}
