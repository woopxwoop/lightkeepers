/**
 * Which of a character's builds the player runs, from the gear they wear
 * (ADR-0051). The audit's artifact check picks it, so the Audit, the planner
 * and the Builds tab all start from the same one.
 */
import { buildSummary } from "#lib/characters/build-summary.js";
import type {
  CharacterOwned,
  InventoryArtifact,
  InventoryWeapon,
} from "#lib/definitions.js";
import { auditArtifacts } from "#lib/roster/artifact-audit.js";
import type { ArtifactGuide } from "#lib/roster/artifact-guides.js";
import { rosterBuildViewFromOwned } from "#lib/roster/roster-build-card.js";
import { levelsKnownIn } from "#lib/roster/roster-progress.js";
import type { CharacterIndex } from "#lib/types/investment.js";

/** Call `ensureEquipmentData()` and `ensureBaseStatData()` first. */
export type WornGear = {
  roster: readonly CharacterOwned[];
  weapons: readonly InventoryWeapon[];
  artifacts: readonly InventoryArtifact[];
  guides?: ReadonlyMap<string, ArtifactGuide>;
};

/** The build's id, or null for a character with one build or nothing worn. */
export function wornBuildId(
  summary: CharacterIndex | null,
  nameId: string,
  { roster, weapons, artifacts, guides }: WornGear,
): string | null {
  const character = roster.find((c) => c.name_id === nameId && c.isOwned);
  if (!summary?.builds || !character) return null;
  const audit = auditArtifacts({
    view: rosterBuildViewFromOwned(character, weapons, artifacts),
    levelsKnown: levelsKnownIn(roster)(character.progress),
    guide: guides?.get(summary.key),
    builds: summary,
  });
  return audit?.buildId ?? null;
}

/** The summary of the worn build; the guide's first when nothing is worn. */
export function wornSummary<T extends CharacterIndex | null>(
  summary: T,
  nameId: string,
  gear: WornGear,
): T | CharacterIndex {
  return summary?.builds
    ? buildSummary(summary, wornBuildId(summary, nameId, gear))
    : summary;
}
