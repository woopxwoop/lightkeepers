/**
 * Hand-written weapon guides (`weapon-guides.json`), attached to the Builds
 * summaries as `guide_weapons`. Never added to `weapons`: that list means "we
 * have sims", so the audit would stop grading gear from the guide.
 */
import guides from "#lib/data/weapon-guides.json" with { type: "json" };
import type { CharacterIndex, GuideWeapon } from "#lib/types/investment.js";

export type WeaponGuide = { sources: string[]; weapons: GuideWeapon[] };

export const WEAPON_GUIDES: ReadonlyMap<string, WeaponGuide> = new Map(
  Object.entries(guides as Record<string, WeaponGuide>),
);

/** Add the character's weapon guide. No summary stays no summary. */
export function withWeaponGuide<T extends CharacterIndex | null>(
  key: string,
  summary: T,
): T {
  const guide = WEAPON_GUIDES.get(key);
  return guide && summary
    ? { ...summary, guide_weapons: guide.weapons }
    : summary;
}
