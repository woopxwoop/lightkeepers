/**
 * Client loader for the build a player runs (ADR-0051): the gear that decides
 * it, and a Builds summary cut down to it for the planner.
 */
import { loadCharacterSummary } from "#lib/app/character-summary.js";
import {
  getRosterArtifactsCached,
  getRosterWeaponsCached,
  loadRosterArtifacts,
  loadRosterWeapons,
} from "#lib/app/roster-inventory.js";
import type { CharacterOwned } from "#lib/definitions.js";
import {
  ensureBaseStatData,
  ensureEquipmentData,
  loadArtifactGuides,
} from "#lib/equipment/equipment-data.js";
import { wornSummary, type WornGear } from "#lib/roster/worn-build.js";
import type { CharacterIndex } from "#lib/types/investment.js";

/** A failed request falls back to that slice's cache, or none. */
export async function loadWornGear(): Promise<Omit<WornGear, "roster">> {
  const [weapons, artifacts, guides] = await Promise.all([
    loadRosterWeapons().catch(() => getRosterWeaponsCached() ?? []),
    loadRosterArtifacts().catch(() => getRosterArtifactsCached() ?? []),
    loadArtifactGuides().catch(() => undefined),
    ensureEquipmentData().catch(() => {}),
    // Without main-stat values by level, pieces count as +20.
    ensureBaseStatData().catch(() => {}),
  ]);
  return { weapons, artifacts, guides };
}

/** `loadCharacterSummary`, for the build the character wears. */
export async function loadWornSummary(
  key: string,
  nameId: string,
  roster: readonly CharacterOwned[],
): Promise<CharacterIndex | null> {
  const summary = await loadCharacterSummary(key);
  if (!summary?.builds) return summary;
  return wornSummary(summary, nameId, { roster, ...(await loadWornGear()) });
}
