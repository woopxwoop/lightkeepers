/**
 * Save one goal change from the companion app (ADR-0037), and list what a goal
 * can be added for.
 *
 * No `$env` imports: `goal-edit-sources.ts` binds the tables, tests pass fakes.
 */
import { isDeepStrictEqual } from "node:util";
import { appendAuditSuggestions } from "#lib/planner/audit-planner-goals.js";
import type { readAudit } from "#lib/server/sync-audit.js";
import type {
  Character,
  InventoryArtifact,
  InventoryWeapon,
} from "#lib/definitions.js";
import {
  ensureBaseStatData,
  ensureEquipmentData,
  loadArtifactGuides,
} from "#lib/equipment/equipment-data.js";
import { wornSummary, type WornGear } from "#lib/roster/worn-build.js";
import {
  applyGoalEdit,
  type GoalEdit,
  type GoalEditContext,
  type GoalEditResult,
} from "#lib/planner/goal-edit.js";
import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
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

export type SyncGoalEdit = GoalEdit | { edit: "audit"; ids: string[] };

export type GoalEditSources = {
  audit: (userId: string) => ReturnType<typeof readAudit>;
  goals: GoalsTable;
  roster: Reader;
  catalog: () => Promise<UpgradeCostsCatalog>;
  characters: () => Promise<Character[]>;
  builds: (simKey: string) => Promise<CharacterIndex | null>;
};

export async function readOwned(
  { roster, characters }: Pick<GoalEditSources, "roster" | "characters">,
  userId: string,
) {
  const [doc, bag, rows] = await Promise.all([
    roster.read(userId, "roster"),
    roster.read(userId, "weapons"),
    characters(),
  ]);
  const saved = parseRosterDoc(doc.data);
  return {
    owned: rosterOwnedFrom(rows, saved),
    weapons: (Array.isArray(bag.data) ? bag.data : []) as InventoryWeapon[],
    /** Only what was saved; `owned` fills in the characters that weren't. */
    saved,
    rev: doc.rev,
    error: doc.error ?? bag.error,
  };
}

/** What the player wears, to tell which build they run (ADR-0051). */
export async function readWornGear(
  roster: Reader,
  userId: string,
): Promise<{
  gear: Pick<WornGear, "artifacts" | "guides">;
  error: unknown;
}> {
  const [bag, guides] = await Promise.all([
    roster.read(userId, "artifacts"),
    loadArtifactGuides(),
    ensureEquipmentData(),
    ensureBaseStatData(),
  ]);
  const artifacts = (
    Array.isArray(bag.data) ? bag.data : []
  ) as InventoryArtifact[];
  return { gear: { artifacts, guides }, error: bag.error };
}

/** As the planner's autofill: an outdated Builds page suggests nothing. */
export function suggestedTarget(
  catalog: UpgradeCostsCatalog,
  item: string,
  summary: CharacterIndex | null,
): CharacterUpgradeConfig | null {
  const row = catalog.characters.find((c) => c.name_id === item);
  if (!row || summary?.upToDate === false) return null;
  return plannerTargetFromBuilds(summary, row.promotes);
}

/** The summary from the source: null when there is none, undefined when it can't be read. */
async function loadSummary(
  catalog: UpgradeCostsCatalog,
  nameId: string,
  builds: GoalEditSources["builds"],
): Promise<CharacterIndex | null | undefined> {
  try {
    return await builds(simKeyForCatalogCharacter(catalog, nameId));
  } catch {
    return undefined;
  }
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
  input: { userId: string; edit: SyncGoalEdit },
): Promise<GoalEditResult | { status: "error"; error: unknown }> {
  const { userId, edit } = input;
  const context: GoalEditContext = {
    catalog: await sources.catalog(),
    owned: [],
    weapons: [],
    suggested: null,
  };
  const nameId =
    edit.edit === "add" && edit.kind === "character"
      ? resolveCatalogCharacterId(context.catalog, edit.item)
      : null;
  const summary = nameId
    ? await loadSummary(context.catalog, nameId, sources.builds)
    : undefined;

  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await sources.goals.read(userId, "goals");
    if (current.error) return { status: "error", error: current.error };
    const stored = parseGoalsState({ goals: current.data });
    let rosterRev: string | null = null;
    let result: GoalEditResult;
    if (edit.edit === "audit") {
      const audit = await sources.audit(userId);
      if (!audit.data) return { status: "error", error: audit.error };
      const { next, inventory } = audit.data;
      rosterRev = inventory.rev;
      const ids = new Set(edit.ids);
      const rows = next.filter((row) => ids.has(row.nameId));
      const { state } = appendAuditSuggestions(
        stored,
        context.catalog,
        rows,
        inventory,
      );
      result = { status: "ok", state };
    } else {
      if (edit.edit === "add") {
        const { owned, weapons, rev, error } = await readOwned(sources, userId);
        if (error) return { status: "error", error };
        Object.assign(context, { owned, weapons });
        if (nameId && summary !== undefined) {
          const worn = summary?.builds
            ? await readWornGear(sources.roster, userId)
            : null;
          if (worn?.error) return { status: "error", error: worn.error };
          context.suggested = suggestedTarget(
            context.catalog,
            nameId,
            worn
              ? wornSummary(summary, nameId, {
                  roster: owned,
                  weapons,
                  ...worn.gear,
                })
              : summary,
          );
        }
        rosterRev = rev;
      }
      result = applyGoalEdit(stored, edit, context);
    }
    if (result.status !== "ok") return result;
    const { goals } = result.state;
    if (isDeepStrictEqual(goals, stored.goals)) return result;

    const written = await sources.goals.write(userId, { goals }, current.rev);
    if (written.status === "written") {
      if (edit.edit === "add" || edit.edit === "audit")
        await catchUp(sources, userId, rosterRev, context.catalog);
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
  catalog: UpgradeCostsCatalog,
): Promise<void> {
  const { owned, weapons, rev, error } = await readOwned(sources, userId);
  if (error) return console.error("goal add, roster check:", error);
  if (rev === usedRev) return;
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await sources.goals.read(userId, "goals");
    if (current.error) {
      return console.error("goal add, catch up:", current.error);
    }
    const stored = parseGoalsState({ goals: current.data });
    const raised = goalsAfterRoster(stored, owned, {
      bag: weapons,
      catalog: catalog.weapons,
    });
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
    const icon = goalRowIcon(goal, catalog, EMOTE_PACK);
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
