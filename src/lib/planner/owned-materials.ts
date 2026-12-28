/**
 * How many of each planner material a player owns, and what that leaves to get.
 * An ID that isn't in the amounts is unknown, which is never the same as 0.
 */
import { craftSpares } from "#lib/planner/crafting.js";
import { craftChainsFromCatalog } from "#lib/planner/upgrade-costs.js";
import type { AggregatedUpgradeCosts } from "#lib/types/calculator-goals.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
import { foldGoodKey } from "#lib/utils.js";

export const MORA_ID = "202";
/** The largest count a GOOD producer writes (Mora stops here). */
const MAX_AMOUNT = 0xffffffff;

/** Material ID to amount. Missing means unknown, 0 means none. */
export type OwnedMaterials = Record<string, number>;

export type MaterialLeft = {
  needed: number;
  /** After crafting, if it's on. Null when unknown. */
  owned: number | null;
  /** All of `needed` when unknown. */
  left: number;
};

export type MaterialsLeft = {
  materials: Record<string, MaterialLeft>;
  mora: MaterialLeft;
  /** In EXP points: any mix of books or ores counts. */
  characterExp: MaterialLeft;
  weaponExp: MaterialLeft;
};

type BagPage = "mora" | "ore" | "specialty" | "development";

/**
 * Where the game's bag shows a material. Scanners read one page at a time, and
 * Inventory Kamera stops at the ores, which come after the weapons.
 */
function bagPage(id: string, ores: ReadonlySet<string>): BagPage {
  if (id === MORA_ID) return "mora";
  if (ores.has(id)) return "ore";
  return Number(id) < 104_000 ? "specialty" : "development";
}

/** A count, or null for one the scanner couldn't read. */
function readAmount(value: unknown): number | null {
  const n =
    typeof value === "string" && value.trim()
      ? Number(value)
      : (value as number);
  // The bag never lists 0 of something. Inventory Kamera writes it when it
  // can't read the number.
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(Math.trunc(n), MAX_AMOUNT);
}

/**
 * The `materials` of a GOOD file, by catalog ID. Keys the planner doesn't use
 * are dropped. A material the file leaves out is 0 if the file has others from
 * the same bag page, and otherwise unknown. Null when nothing could be read.
 */
export function ownedFromGood(
  materials: unknown,
  catalog: UpgradeCostsCatalog,
): OwnedMaterials | null {
  if (!materials || typeof materials !== "object" || Array.isArray(materials))
    return null;
  const listed = new Map<string, number | null>();
  for (const [key, value] of Object.entries(materials)) {
    const fold = foldGoodKey(key);
    const amount = readAmount(value);
    const seen = listed.get(fold);
    // Two spellings of one key are the same stack, so never add them up.
    listed.set(fold, Math.max(amount ?? 0, seen ?? 0) || null);
  }

  const ores = new Set(catalog.curves.weaponExpItems.map(({ id }) => `${id}`));
  const items = Object.entries(catalog.materials).map(([id, { name }]) => ({
    id,
    page: bagPage(id, ores),
    amount: listed.get(foldGoodKey(name)),
  }));
  const scanned = new Set(
    items.filter(({ amount }) => amount).map(({ page }) => page),
  );
  const owned: OwnedMaterials = {};
  for (const { id, page, amount } of items) {
    if (amount) owned[id] = amount;
    else if (amount === undefined && scanned.has(page)) owned[id] = 0;
  }
  return scanned.size > 0 ? owned : null;
}

function leftOf(needed: number, owned: number | null): MaterialLeft {
  return { needed, owned, left: Math.max(0, needed - (owned ?? 0)) };
}

/** Total EXP in the bag, or null when any of the items is unknown. */
function expOwned(
  items: readonly { id: number; exp: number }[],
  owned: OwnedMaterials,
): number | null {
  let total = 0;
  for (const { id, exp } of items) {
    const amount = owned[id];
    if (amount === undefined) return null;
    total += amount * exp;
  }
  return total;
}

/**
 * What the goals still need. With `craft`, spare lower ranks are turned into
 * higher ones first. Ranks aren't crafted when any of them is unknown.
 */
export function materialsLeft(
  costs: AggregatedUpgradeCosts,
  owned: OwnedMaterials,
  catalog: UpgradeCostsCatalog,
  craft: boolean,
): MaterialsLeft {
  const after = new Map<string, number>();
  for (const ids of craft ? craftChainsFromCatalog(catalog) : []) {
    if (ids.some((id) => owned[id] === undefined)) continue;
    const chain = ids.map((id) => ({
      id: String(id),
      held: owned[id]!,
      needed: costs.materials[id] ?? 0,
    }));
    craftSpares(chain).forEach((count, i) => after.set(chain[i]!.id, count));
  }
  const { avatarExpItems, weaponExpItems } = catalog.curves;
  return {
    materials: Object.fromEntries(
      Object.entries(costs.materials)
        .filter(([, needed]) => needed > 0)
        .map(([id, needed]) => [
          id,
          leftOf(needed, after.get(id) ?? owned[id] ?? null),
        ]),
    ),
    mora: leftOf(costs.mora, owned[MORA_ID] ?? null),
    characterExp: leftOf(costs.characterExp, expOwned(avatarExpItems, owned)),
    weaponExp: leftOf(costs.weaponExp, expOwned(weaponExpItems, owned)),
  };
}
