/**
 * Reads paimon.moe's Excel export (Settings of its Wish page). It has no UID
 * and no pull IDs, so the player gives the first, and the second are made up.
 * Times are the game server's own, as the game sent them.
 *
 * Its Pity and Guaranteed columns aren't used: they are worked out from the
 * same rows and from paimon.moe's own banner list.
 */
import { MAX_PULLS_WITHOUT_IDS, withMadeUpIds } from "#lib/pulls/made-up-id.js";
import {
  isPullTime,
  WISH_BANNERS,
  type Pull,
  type WishBanner,
} from "#lib/pulls/pull.js";
import type { ItemLookup } from "#lib/pulls/uigf-import.js";
import { readXlsx, type SheetRow } from "#lib/pulls/xlsx.js";

const SHEETS: Record<string, WishBanner> = {
  "Character Event": WISH_BANNERS.character,
  "Weapon Event": WISH_BANNERS.weapon,
  Standard: WISH_BANNERS.standard,
  "Beginners' Wish": WISH_BANNERS.beginner,
  "Chronicled Wish": WISH_BANNERS.chronicled,
};

export type PaimonResult =
  { ok: true; pulls: Pull[] } | { ok: false; message: string };

class PaimonError extends Error {}

const CHANGED = "This file was changed. Export it again.";

function columns(header: SheetRow | undefined) {
  const at = (title: string) => {
    const found = Object.entries(header ?? {}).find(([, t]) => t === title);
    if (!found) throw new PaimonError("This isn't a paimon.moe file.");
    return found[0];
  };
  return {
    name: at("Name"),
    time: at("Time"),
    rank: at("⭐"),
    roll: at("#Roll"),
  };
}

function readSheet(
  [header, ...rows]: readonly SheetRow[],
  banner: WishBanner,
  lookup: ItemLookup,
): Pull[] {
  const at = columns(header);
  let roll = 0;
  let last = "";
  return rows.map((row): Pull => {
    const name = row[at.name] ?? "";
    const time = row[at.time] ?? "";
    const rank = Number(row[at.rank]);
    const next = Number(row[at.roll]);
    // It counts up by one and starts over with each new banner.
    const inOrder = next === roll + 1 || next === 1;
    if (!inOrder || !isPullTime(time) || time < last) {
      throw new PaimonError(CHANGED);
    }
    // paimon.moe calls every item it doesn't know a 3-star.
    if (!name || name === "Unknown") {
      throw new PaimonError("This file has unknown items. Export it again.");
    }
    roll = next;
    last = time;
    const item = lookup({ itemId: "", name });
    const known = item?.rank ?? rank;
    if (known !== rank || (rank !== 3 && rank !== 4 && rank !== 5)) {
      throw new PaimonError(CHANGED);
    }
    return { id: "", banner, itemId: item?.itemId ?? "", rank, time };
  });
}

export async function parsePaimonFile(
  bytes: Uint8Array,
  lookup: ItemLookup,
): Promise<PaimonResult> {
  try {
    const sheets = await readXlsx(bytes).catch(() => {
      throw new PaimonError("Could not read this file.");
    });
    const known = Object.entries(SHEETS).filter(([name]) => sheets.has(name));
    if (known.length === 0) {
      throw new PaimonError("This isn't a paimon.moe file.");
    }
    const pulls = known.flatMap(([name, banner]) =>
      readSheet(sheets.get(name)!, banner, lookup),
    );
    if (pulls.length === 0) {
      throw new PaimonError("This file has no Genshin pulls.");
    }
    if (pulls.length > MAX_PULLS_WITHOUT_IDS) {
      throw new PaimonError("This file has too many pulls.");
    }
    return { ok: true, pulls: withMadeUpIds(pulls) };
  } catch (error) {
    if (error instanceof PaimonError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}
