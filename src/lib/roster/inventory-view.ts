/**
 * Inventory page view logic: which bag rows show, in what order, and which one
 * is open. Rows keep their index in the bag as an id, since GOOD items have
 * none of their own and identical copies are common.
 */
import type {
  InventoryArtifact,
  InventoryArtifactSlot,
  InventoryWeapon,
} from "#lib/definitions.js";
import { INVENTORY_ARTIFACT_SLOTS } from "#lib/roster/roster-inventory.js";

export const INVENTORY_TABS = ["artifacts", "weapons"] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];

/** Tiles added per step; a full bag holds thousands. */
export const INVENTORY_PAGE_SIZE = 120;

type InventoryRowBase = {
  /** Index in the bag. */
  id: number;
  /** What the filter buttons match: artifact slot or weapon type. */
  group: string;
  spare: boolean;
};
export type ArtifactRow = InventoryRowBase & {
  kind: "artifact";
  group: InventoryArtifactSlot;
  item: InventoryArtifact;
};
export type WeaponRow = InventoryRowBase & {
  kind: "weapon";
  item: InventoryWeapon;
  /** Null while equipment tables load, and for unknown weapons. */
  stars: number | null;
};
export type InventoryRow = ArtifactRow | WeaponRow;

/** Best first: rarity, then level; sets stay together in slot order. */
export function artifactRows(
  artifacts: readonly InventoryArtifact[],
): ArtifactRow[] {
  return artifacts
    .map((item, id): ArtifactRow => ({
      kind: "artifact",
      id,
      group: item.slotKey,
      spare: !item.location,
      item,
    }))
    .sort(
      (a, b) =>
        b.item.rarity - a.item.rarity ||
        b.item.level - a.item.level ||
        a.item.setKey.localeCompare(b.item.setKey) ||
        INVENTORY_ARTIFACT_SLOTS.indexOf(a.group) -
          INVENTORY_ARTIFACT_SLOTS.indexOf(b.group) ||
        a.id - b.id,
    );
}

/** Best first: rarity, then level; copies of a weapon stay together. */
export function weaponRows(
  weapons: readonly InventoryWeapon[],
  infoFor: (key: string) => { stars: number | null; type: string | null },
): WeaponRow[] {
  return weapons
    .map((item, id): WeaponRow => {
      const { stars, type } = infoFor(item.key);
      return {
        kind: "weapon",
        id,
        group: type ?? "",
        spare: !item.location,
        item,
        stars,
      };
    })
    .sort(
      (a, b) =>
        (b.stars ?? 0) - (a.stars ?? 0) ||
        b.item.level - a.item.level ||
        a.item.key.localeCompare(b.item.key) ||
        b.item.refinement - a.item.refinement ||
        a.id - b.id,
    );
}

/** `group` null shows every slot / type. */
export function inventoryFilterRows<T extends InventoryRow>(
  rows: readonly T[],
  group: string | null,
  spareOnly: boolean,
): T[] {
  return rows.filter(
    (row) =>
      (group === null || row.group === group) && (!spareOnly || row.spare),
  );
}

/** The requested row when it is showing; else null. */
export function inventoryRequestedRow<T extends InventoryRow>(
  rows: readonly T[],
  requested: string | null,
): T | null {
  if (!requested) return null;
  return rows.find((row) => String(row.id) === requested) ?? null;
}
