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
import {
  getRosterArtifactsCached,
  getRosterWeaponsCached,
  loadRosterArtifacts,
  loadRosterWeapons,
} from "#lib/app/roster-inventory.js";
import { gradeAuditRoster, type AuditRow } from "#lib/roster/audit-grades.js";
import type { CharacterOwned } from "#lib/definitions.js";
import {
  loadArtifactGuides,
  artifactSetByKey,
  ensureBaseStatData,
  ensureEquipmentData,
  weaponByKey,
} from "#lib/equipment/equipment-data.js";
import { translateStatKey } from "#lib/utils.js";

export async function loadAuditGrades(
  /** Off: artifacts are neither loaded nor graded. */
  { artifactChecks }: { artifactChecks: boolean },
): Promise<(roster: readonly CharacterOwned[]) => AuditRow[]> {
  const [weapons, artifacts, guides] = await Promise.all([
    loadRosterWeapons().catch(() => getRosterWeaponsCached() ?? []),
    artifactChecks
      ? loadRosterArtifacts().catch(() => getRosterArtifactsCached() ?? [])
      : null,
    artifactChecks ? loadArtifactGuides() : undefined,
  ]);
  // Base stats hold main-stat values by level; without them pieces count as +20.
  await Promise.all([
    ensureEquipmentData().catch(() => {}),
    artifactChecks ? ensureBaseStatData().catch(() => {}) : null,
  ]);
  const index = await loadCharacterIndex();

  return (roster) =>
    gradeAuditRoster({
      roster,
      guides,
      weapons,
      artifacts,
      summaryFor: (key) => characterSummaryFromIndex(index, key),
      summaryError: false,
      resolvers: {
        getWeaponStars: (key) => weaponByKey.get(key)?.stars ?? 0,
        getSetName: (key) => artifactSetByKey.get(key)?.name ?? null,
        translateStat: translateStatKey,
      },
    });
}
