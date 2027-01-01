/**
 * Client loader for Build Audit: GOOD gear slices + Builds summaries, then returns
 * the grading pass, so ignoring someone regrades without loading again. Not part of layout bootstrap.
 * A failed weapons or artifacts request falls back to that slice's cache, or
 * none. Throws when the Builds index can't load — nothing is gradable without it.
 *
 * Stygian usage (tierlist) is loaded separately by the page — rows don't
 * depend on it, only ordering does.
 */

import {
  characterSummaryFromIndex,
  loadCharacterIndex,
} from "#lib/app/character-summary.js";
import { loadWornGear } from "#lib/app/worn-summary.js";
import { gradeAuditRoster, type AuditRow } from "#lib/roster/audit-grades.js";
import type { CharacterOwned } from "#lib/definitions.js";
import {
  artifactSetByKey,
  weaponByKey,
} from "#lib/equipment/equipment-data.js";
import { translateStatKey } from "#lib/utils.js";

export async function loadAuditGrades(
  /** Off: artifacts only show which build someone wears; they aren't graded. */
  { artifactChecks }: { artifactChecks: boolean },
): Promise<(roster: readonly CharacterOwned[]) => AuditRow[]> {
  const [gear, index] = await Promise.all([
    loadWornGear(),
    loadCharacterIndex(),
  ]);

  return (roster) =>
    gradeAuditRoster({
      roster,
      ...gear,
      artifactChecks,
      summaryFor: (key) => characterSummaryFromIndex(index, key),
      summaryError: false,
      resolvers: {
        getWeaponStars: (key) => weaponByKey.get(key)?.stars ?? 0,
        getSetName: (key) => artifactSetByKey.get(key)?.name ?? null,
        translateStat: translateStatKey,
      },
    });
}
