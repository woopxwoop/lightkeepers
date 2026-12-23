/**
 * One change to the goal list, as the companion app sends it (ADR-0037).
 * Pure: `server/goal-edit.ts` applies it to the stored list and saves.
 */
import {
  findGoal,
  removeGoal,
  replaceGoal,
  toggleGoalStarred,
} from "#lib/planner/calculator-goals.js";
import {
  appendCatalogCharacterGoal,
  appendCatalogWeaponGoal,
  patchCharacterGoalSide,
  patchWeaponGoalSide,
} from "#lib/planner/planner-goal-edits.js";
import type { CharacterOwned, InventoryWeapon } from "#lib/definitions.js";
import type {
  CalculatorGoal,
  CalculatorGoalsState,
} from "#lib/types/calculator-goals.js";
import type {
  CharacterUpgradeConfig,
  UpgradeCostsCatalog,
  WeaponUpgradeConfig,
} from "#lib/types/upgrade-costs.js";

export type GoalEdit = { id: string } & (
  | {
      edit: "add";
      kind: "character" | "weapon";
      /** As `goalItem`. */
      item: string;
    }
  | { edit: "target"; kind: "character"; target: CharacterUpgradeConfig }
  | { edit: "target"; kind: "weapon"; target: WeaponUpgradeConfig }
  | { edit: "star"; starred: boolean }
  | { edit: "remove" }
);

export type GoalEditContext = {
  catalog: UpgradeCostsCatalog;
  /** The rest only matters for an add. */
  owned: readonly CharacterOwned[];
  weapons: readonly InventoryWeapon[];
  /** The character's target from Builds, if known. */
  suggested: CharacterUpgradeConfig | null;
};

/** `gone`: removed elsewhere. `refused`: it can't be done, and why. */
export type GoalEditResult =
  | { status: "ok"; state: CalculatorGoalsState }
  | { status: "gone" }
  | { status: "refused"; error: string };

/** What the goal raises: a character's `name_id` or a weapon's id as text. */
export const goalItem = (goal: CalculatorGoal): string =>
  goal.kind === "character" ? goal.name_id : String(goal.weapon_id);

const refused = (error: string) => ({ status: "refused" as const, error });

/** Repeating any edit gives the same list as making it once. */
export function applyGoalEdit(
  state: CalculatorGoalsState,
  edit: GoalEdit,
  context: GoalEditContext,
): GoalEditResult {
  const ok = (next: CalculatorGoalsState) =>
    ({ status: "ok", state: next }) as const;
  const goal = findGoal(state, edit.id);

  if (edit.edit === "remove") {
    return ok(goal ? removeGoal(state, edit.id) : state);
  }
  if (edit.edit === "add") {
    // Sent twice: the first one made it.
    return goal ? ok(state) : addGoal(state, edit, context);
  }
  if (!goal) return { status: "gone" };
  if (edit.edit === "star") {
    return edit.starred === !!goal.starred
      ? ok(state)
      : ok(replaceGoal(state, toggleGoalStarred(goal)));
  }

  const { catalog } = context;
  if (goal.kind === "character" && edit.kind === "character") {
    const row = catalog.characters.find((c) => c.name_id === goal.name_id);
    if (!row) return refused("The planner has no costs for this goal yet.");
    return ok(
      replaceGoal(
        state,
        patchCharacterGoalSide(goal, row.promotes, "target", edit.target),
      ),
    );
  }
  if (goal.kind === "weapon" && edit.kind === "weapon") {
    const row = catalog.weapons.find((w) => w.id === goal.weapon_id);
    if (!row) return refused("The planner has no costs for this goal yet.");
    return ok(
      replaceGoal(
        state,
        patchWeaponGoalSide(goal, row.promotes, "target", edit.target),
      ),
    );
  }
  return refused("This target doesn't fit the goal.");
}

/** New goals are starred, as in the site's farming itinerary. */
function addGoal(
  state: CalculatorGoalsState,
  edit: Extract<GoalEdit, { edit: "add" }>,
  { catalog, owned, weapons, suggested }: GoalEditContext,
): GoalEditResult {
  const opts = { id: edit.id, owned, weapons, starred: true };
  const added =
    edit.kind === "character"
      ? appendCatalogCharacterGoal(state, catalog, edit.item, opts)
      : appendCatalogWeaponGoal(state, catalog, Number(edit.item), opts);
  if (!added.ok) return refused(added.error);
  const { goal } = added;
  if (goal.kind !== "character" || !suggested) {
    return { status: "ok", state: added.state };
  }
  const row = catalog.characters.find((c) => c.name_id === goal.name_id)!;
  return {
    status: "ok",
    state: replaceGoal(
      added.state,
      patchCharacterGoalSide(goal, row.promotes, "target", suggested),
    ),
  };
}
