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

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** For narrow spots: long numbers, which only Mora has, become "16.7M". */
export function formatShortCount(n: number): string {
  return n < 100_000 ? formatCount(n) : compact.format(n);
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}
