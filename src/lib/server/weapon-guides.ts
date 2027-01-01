/**
 * Hand-written weapon guides (`weapon-guides.json`), attached to the Builds
 * summaries as `guide_weapons`. Never added to `weapons`: that list means "we
 * have sims", so the audit would stop grading gear from the guide.
 */
import guides from "#lib/data/weapon-guides.json" with { type: "json" };
import type { CharacterIndex, GuideWeapon } from "#lib/types/investment.js";

export type WeaponGuide = {
  sources: string[];
  weapons: GuideWeapon[];
  /** By build id, each best first (ADR-0051). `weapons` holds them all. */
  builds?: Record<string, GuideWeapon[]>;
};

export const WEAPON_GUIDES: ReadonlyMap<string, WeaponGuide> = new Map(
  Object.entries(guides as Record<string, WeaponGuide>),
);

/** Add the weapon guide of the character, or of one build. No summary stays no summary. */
export function withWeaponGuide<T extends CharacterIndex | null>(
  key: string,
  summary: T,
  build?: string,
): T {
  const guide = WEAPON_GUIDES.get(key);
  return guide && summary
    ? {
        ...summary,
        guide_weapons: (build && guide.builds?.[build]) || guide.weapons,
      }
    : summary;
}
