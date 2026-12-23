/** What `goal-edit.ts` reads and writes, bound to the database and CDN. */
import { goalsDoc, rosterDoc } from "#lib/server/account-doc-tables.js";
import { getCharacterSummary } from "#lib/server/character-summary.js";
import { loadCharacters } from "#lib/server/characters.js";
import type { GoalEditSources } from "#lib/server/goal-edit.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";

export const goalEditSources: GoalEditSources = {
  goals: goalsDoc,
  roster: rosterDoc,
  catalog: getUpgradeCostsCatalog,
  characters: loadCharacters,
  builds: getCharacterSummary,
};
