import { expItemsNeeded } from "#lib/planner/upgrade-costs.js";
import type {
  UpgradeCostItem,
  UpgradeCostsCatalog,
} from "#lib/types/upgrade-costs.js";

/** Character EXP books covering `exp`. */
export function characterExpBooks(
  exp: number,
  catalog: UpgradeCostsCatalog,
): UpgradeCostItem[] {
  if (exp <= 0) return [];
  return expItemsNeeded(
    exp,
    catalog.curves.avatarExpItems.map((it) => ({ id: it.id, exp: it.exp })),
  );
}

/** Weapon enhancement ores covering `exp`. */
export function weaponExpOres(
  exp: number,
  catalog: UpgradeCostsCatalog,
): UpgradeCostItem[] {
  if (exp <= 0) return [];
  return expItemsNeeded(
    exp,
    catalog.curves.weaponExpItems.map((it) => ({ id: it.id, exp: it.exp })),
  );
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}
