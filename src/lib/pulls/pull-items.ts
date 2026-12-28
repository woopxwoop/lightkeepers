/**
 * Which character or weapon a pull was, for its art, and for files that leave
 * out an item's ID or rarity.
 */
import {
  ensureEquipmentData,
  weaponById,
} from "#lib/equipment/equipment-data.js";
import type { ItemLookup } from "#lib/pulls/uigf-import.js";

export type PullItem = {
  name: string;
  rank: number;
  /** Characters only. */
  nameId?: string;
  /** Weapons only: the banner art, and the icon to use when that is missing. */
  art?: string;
  icon?: string;
};

export type PullCharacter = {
  game_id: number;
  name_id: string;
  name: string | null;
  rarity: number | null;
};

/** By item ID, as the game numbers characters and weapons. */
export type PullItems = ReadonlyMap<string, PullItem>;

export async function loadPullItems(
  characters: readonly PullCharacter[],
): Promise<PullItems> {
  await ensureEquipmentData();
  const items = new Map<string, PullItem>();
  for (const { game_id, name_id, name, rarity } of characters) {
    if (!name || !rarity) continue;
    items.set(String(game_id), { name, rank: rarity, nameId: name_id });
  }
  for (const weapon of weaponById.values()) {
    items.set(String(weapon.id), {
      name: weapon.name,
      rank: weapon.stars,
      art: weapon.splashIcon,
      icon: weapon.awakenIcon || weapon.icon,
    });
  }
  return items;
}

/**
 * Chinese names, because UIGF 2.2 names items only that way. Old files hold old
 * items, so the list needs no updates. From https://github.com/UIGF-org/UIGF-API
 * (MIT License, Copyright (c) 2022 Masterain):
 * https://api.uigf.org/dict/genshin/chs.json
 */
async function chineseNames(): Promise<Record<string, number>> {
  return (await import("#lib/data/wish-names-chs.json")).default;
}

/** Finds items by ID, or by their English or Chinese name. */
export async function pullItemLookup(items: PullItems): Promise<ItemLookup> {
  const idByName = new Map<string, string>();
  for (const [name, id] of Object.entries(await chineseNames())) {
    idByName.set(name, String(id));
  }
  for (const [id, { name }] of items) idByName.set(name, id);
  return ({ itemId, name }) => {
    const id = itemId || idByName.get(name);
    const item = id && items.get(id);
    return item ? { itemId: id, rank: item.rank } : undefined;
  };
}
