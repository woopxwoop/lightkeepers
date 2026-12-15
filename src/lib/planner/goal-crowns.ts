/**
 * The crowns a character goal asks for, with what each one is worth.
 *
 * Goals store plain targets, not where a 10 came from. A crown counts as
 * suggested while the goal raises that talent to 10 and the Builds data still
 * recommends it, so a 10 picked by hand against the data stays unmarked.
 */

import { TALENT_SLOT_LABELS } from "#lib/characters/character-builds.js";
import type { TalentCrown } from "#lib/investment/upgrade-priority.js";
import { simKeyForCatalogCharacter } from "#lib/planner/planner-goal-edits.js";
import { suggestedCrown } from "#lib/planner/planner-targets.js";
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

function crownedTalents(goal: CharacterCalculatorGoal) {
  return GOAL_TALENTS.filter(
    ({ key }) =>
      goal.start.talents[key] < MAX_TALENT &&
      goal.target.talents[key] >= MAX_TALENT,
  );
}

/** Whether any goal raises a talent to 10, so Builds data is worth loading. */
export function goalsNeedCrownData(goals: readonly CalculatorGoal[]): boolean {
  return goals.some(
    (goal) => goal.kind === "character" && crownedTalents(goal).length > 0,
  );
}

/** Suggested crowns for one goal, in talent order. */
export function goalCrowns(
  goal: CalculatorGoal,
  builds: CharacterIndex | null | undefined,
): GoalCrown[] {
  if (goal.kind !== "character") return [];
  // Target autofill ignores outdated summaries; so does its explanation.
  if (isStaleBuildSummary(goal.name_id) || builds?.upToDate === false) {
    return [];
  }
  return crownedTalents(goal).flatMap(({ slot }) => {
    const crown = suggestedCrown(builds, slot);
    return crown ? [{ slot, label: TALENT_SLOT_LABELS[slot], crown }] : [];
  });
}

/** Suggested crowns by goal id; goals without one are left out. */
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
