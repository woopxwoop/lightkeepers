/**
 * Save one goal change from the companion app (ADR-0037), and list what a goal
 * can be added for.
 *
 * No `$env` imports: `goal-edit-sources.ts` binds the tables, tests pass fakes.
 */
import { isDeepStrictEqual } from "node:util";
import type { Character, InventoryWeapon } from "#lib/definitions.js";
import {
  applyGoalEdit,
  type GoalEdit,
  type GoalEditContext,
  type GoalEditResult,
} from "#lib/planner/goal-edit.js";
import {
  createCharacterGoal,
  createWeaponGoal,
  parseGoalsState,
} from "#lib/planner/calculator-goals.js";
import { goalRowIcon } from "#lib/planner/goal-row.js";
import { plannerTargetFromBuilds } from "#lib/planner/planner-targets.js";
import {
  resolveCatalogCharacterId,
  simKeyForCatalogCharacter,
} from "#lib/planner/planner-goal-edits.js";
import type { GoalsTable } from "#lib/server/goals-write.js";
import { goalsAfterRoster } from "#lib/planner/goals-from-roster.js";
import { parseRosterDoc, rosterOwnedFrom } from "#lib/sync/roster-doc.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import type {
  CharacterUpgradeConfig,
  UpgradeCostsCatalog,
} from "#lib/types/upgrade-costs.js";
import { isOwnedNameId, ownedNameIds, toGoodKey } from "#lib/utils.js";

/** Same bound as `writeLegacy` in `account-doc.ts`. */
const WRITE_ATTEMPTS = 5;

type Reader = Pick<GoalsTable, "read">;

export type GoalEditSources = {
  goals: GoalsTable;
  roster: Reader;
  catalog: () => Promise<UpgradeCostsCatalog>;
  characters: () => Promise<Character[]>;
  builds: (simKey: string) => Promise<CharacterIndex | null>;
};

async function readOwned(
  { roster, characters }: Pick<GoalEditSources, "roster" | "characters">,
  userId: string,
) {
  const [doc, bag, rows] = await Promise.all([
    roster.read(userId, "roster"),
    roster.read(userId, "weapons"),
    characters(),
  ]);
  return {
    owned: rosterOwnedFrom(rows, parseRosterDoc(doc.data)),
    weapons: (Array.isArray(bag.data) ? bag.data : []) as InventoryWeapon[],
    rev: doc.rev,
    error: doc.error ?? bag.error,
  };
}

/** As the planner's autofill: a missing or outdated Builds page suggests nothing. */
async function suggestedTarget(
  catalog: UpgradeCostsCatalog,
  item: string,
  builds: GoalEditSources["builds"],
): Promise<CharacterUpgradeConfig | null> {
  const nameId = resolveCatalogCharacterId(catalog, item);
  const row = catalog.characters.find((c) => c.name_id === nameId);
  if (!row) return null;
  const summary = await builds(
    simKeyForCatalogCharacter(catalog, row.name_id),
  ).catch(() => undefined);
  if (summary === undefined || summary?.upToDate === false) return null;
  return plannerTargetFromBuilds(summary, row.promotes);
}

/**
 * Apply `edit` to the stored list and write it only while that list is still
 * the stored one; a save in between is read again. An edit that changes
 * nothing writes nothing, so open tabs keep their revision.
 *
 * An add also starts from the roster, which is another row. It is read for
 * each try, and `catchUp` covers an upload that lands after that.
 */
export async function saveGoalEdit(
  sources: GoalEditSources,
  input: { userId: string; edit: GoalEdit },
): Promise<GoalEditResult | { status: "error"; error: unknown }> {
  const { userId, edit } = input;
  const context: GoalEditContext = {
    catalog: await sources.catalog(),
    owned: [],
    weapons: [],
    suggested: null,
  };
  if (edit.edit === "add") {
    if (edit.kind === "character") {
      context.suggested = await suggestedTarget(
        context.catalog,
        edit.item,
        sources.builds,
      );
    }
  }

  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await sources.goals.read(userId, "goals");
    if (current.error) return { status: "error", error: current.error };
    const stored = parseGoalsState({ goals: current.data });
    let rosterRev: string | null = null;
    if (edit.edit === "add") {
      const { rev, error, ...owned } = await readOwned(sources, userId);
      if (error) return { status: "error", error };
      Object.assign(context, owned);
      rosterRev = rev;
    }
    const result = applyGoalEdit(stored, edit, context);
    if (result.status !== "ok") return result;
    const { goals } = result.state;
    if (isDeepStrictEqual(goals, stored.goals)) return result;

    const written = await sources.goals.write(userId, { goals }, current.rev);
    if (written.status === "written") {
      if (edit.edit === "add") await catchUp(sources, userId, rosterRev);
      return result;
    }
    if (written.status === "error") {
      return { status: "error", error: written.error };
    }
  }
  return {
    status: "error",
    error: new Error("goal change kept losing to other saves"),
  };
}

/**
 * An upload saves the roster, then raises the stored goals. One that did both
 * between an add's roster read and its write never saw the new goal, so raise
 * the goals as it would have. One that saves its roster after this look sees
 * the goal by itself. The add is saved either way, and the next upload also
 * catches up, so a failure here only gets logged.
 */
async function catchUp(
  sources: GoalEditSources,
  userId: string,
  usedRev: string | null,
): Promise<void> {
  const { owned, rev, error } = await readOwned(sources, userId);
  if (error) return console.error("goal add, roster check:", error);
  if (rev === usedRev) return;
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await sources.goals.read(userId, "goals");
    if (current.error) {
      return console.error("goal add, catch up:", current.error);
    }
    const stored = parseGoalsState({ goals: current.data });
    const raised = goalsAfterRoster(stored, owned);
    if (raised === stored) return;
    const { goals } = raised;
    const written = await sources.goals.write(userId, { goals }, current.rev);
    if (written.status === "written") return;
    if (written.status === "error") {
      return console.error("goal add, catch up:", written.error);
    }
  }
  console.error("goal add, catch up: kept losing to other saves");
}

/** Everything a goal can be added for, owned first, in the planner's order. */
export async function goalChoices(
  sources: Pick<GoalEditSources, "roster" | "catalog" | "characters">,
  userId: string,
) {
  const catalog = await sources.catalog();
  const { owned, weapons, error } = await readOwned(sources, userId);
  if (error) return { choices: [], error };
  const ownedIds = ownedNameIds(owned);
  const held = new Set(weapons.map((weapon) => weapon.key));
  const choice = (
    goal: Parameters<typeof goalRowIcon>[0],
    item: string,
    name: string,
    isOwned: boolean,
  ) => {
    const icon = goalRowIcon(goal, catalog, {});
    return {
      kind: goal.kind,
      item,
      name,
      owned: isOwned,
      ...(icon ? { icon } : {}),
    };
  };
  const choices = [
    ...catalog.characters.map((c) =>
      choice(
        createCharacterGoal(c.name_id, { id: "" }),
        c.name_id,
        c.name,
        isOwnedNameId(c.name_id, ownedIds),
      ),
    ),
    ...catalog.weapons.map((w) =>
      choice(
        createWeaponGoal(w.id, { id: "" }),
        String(w.id),
        w.name,
        held.has(toGoodKey(w.name)),
      ),
    ),
  ];
  return {
    choices: [
      ...choices.filter((c) => c.owned),
      ...choices.filter((c) => !c.owned),
    ],
    error: null,
  };
}
