/** What `goal-edit.ts` reads and writes, bound to the database and CDN. */
import {
  goalsDoc,
  rosterDoc,
  ignoredDoc,
} from "#lib/server/account-doc-tables.js";
import {
  getCharacterSummary,
  getCharacterIndexFile,
} from "#lib/server/character-summary.js";
import { loadFromCdn } from "#lib/server/cdn-proxy.js";
import { readAudit } from "#lib/server/sync-audit.js";
import { getTierList } from "#lib/server/tierlist.js";
import { loadCharacters } from "#lib/server/characters.js";
import type { GoalEditSources } from "#lib/server/goal-edit.js";
import { getUpgradeCostsCatalog } from "#lib/server/upgrade-costs.js";

export const goalEditSources: GoalEditSources = {
  goals: goalsDoc,
  roster: rosterDoc,
  catalog: getUpgradeCostsCatalog,
  characters: loadCharacters,
  builds: getCharacterSummary,
  audit: (userId) =>
    readAudit(
      {
        roster: rosterDoc,
        characters: loadCharacters,
        ignored: ignoredDoc,
        tierList: getTierList,
        index: () =>
          loadFromCdn({
            route: "Build Audit",
            what: "Builds",
            load: getCharacterIndexFile,
          }),
      },
      userId,
    ),
};
