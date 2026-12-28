/**
 * Read a UIGF wish history file: 4.x (`hk4e`, many accounts) and the older
 * 2.2 to 3.0 (`list`, one account). Other games in a 4.x file are ignored.
 *
 * https://uigf.org/en/standards/uigf.html
 * https://uigf.org/en/standards/uigf-legacy-v3.0.html
 *
 * One record that can't be read refuses the whole file. Skipping it would
 * leave a hole, and every count after it would be wrong.
 */
import { MAX_PULLS_WITHOUT_IDS, withMadeUpIds } from "#lib/pulls/made-up-id.js";
import {
  comparePullIds,
  formatPullTime,
  isBanner,
  isGamePullId,
  isItemId,
  isPullId,
  isPullTime,
  WISH_BANNERS,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";
import { isUid, uidServer } from "#lib/pulls/uid.js";

export const MAX_UIGF_FILE_BYTES = 10 * 1024 * 1024;

export type UigfParseResult =
  { ok: true; accounts: PullBatch[] } | { ok: false; message: string };

/**
 * Finds an item by ID, or by name when the ID is empty. Used when a record
 * lacks its item ID or rarity: 2.2 files may name items only in Chinese.
 */
export type ItemLookup = (item: {
  itemId: string;
  name: string;
}) => { itemId: string; rank: number } | undefined;

type Json = Record<string, unknown>;

class UigfError extends Error {}

export const TOO_LARGE = {
  ok: false,
  message: "This file is too large (max 10 MB).",
} as const;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A string or whole number as text. IDs must not come through here: 19 digits lose precision. */
function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  return Number.isSafeInteger(value) ? String(value) : "";
}

function readUid(value: unknown): string {
  const uid = text(value);
  if (!isUid(uid)) {
    throw new UigfError("This file has no valid UID.");
  }
  return uid;
}

function readOffset(value: unknown): number {
  if (!Number.isInteger(value) || Math.abs(value as number) > 14) {
    throw new UigfError("This file has no valid time zone.");
  }
  return value as number;
}

/** Check the time and move it from the file's UTC offset to the server's. */
function readTime(value: unknown, shiftHours: number): string {
  const time = text(value);
  if (isPullTime(time)) {
    const ms = Date.parse(`${time.replace(" ", "T")}Z`);
    const shifted = formatPullTime(ms + shiftHours * 3_600_000);
    if (isPullTime(shifted)) return shifted;
  }
  throw new UigfError("A pull in this file has no valid date.");
}

function readBanner(item: Json): WishBanner {
  const gachaType = text(item.gacha_type);
  const fromGame = gachaType === "400" ? WISH_BANNERS.character : gachaType;
  const banner = text(item.uigf_gacha_type) || fromGame;
  if (!isBanner(banner)) {
    throw new UigfError("This file has a banner we don't know yet.");
  }
  if (isBanner(fromGame) && fromGame !== banner) {
    throw new UigfError("A pull in this file names two different banners.");
  }
  return banner;
}

function readItem(
  item: Json,
  lookup?: ItemLookup,
): Pick<Pull, "itemId" | "rank"> {
  // Anything but a number is a tracker's stand-in for an item it didn't know.
  const givenId = isItemId(text(item.item_id)) ? text(item.item_id) : "";
  const givenRank = text(item.rank_type);
  const found =
    givenId && givenRank
      ? undefined
      : lookup?.({ itemId: givenId, name: text(item.name) });
  const itemId = givenId || found?.itemId || "";
  // Weapon IDs have five digits; the third is the rarity.
  const fromId = /^1\d[1-5]\d{2}$/.test(itemId) ? itemId[2] : found?.rank;
  const rank = Number(givenRank || fromId);
  if (rank !== 3 && rank !== 4 && rank !== 5) {
    throw new UigfError("A pull in this file has no rarity.");
  }
  return { itemId, rank };
}

function readAccount(
  uid: string,
  offset: number,
  list: unknown,
  lookup?: ItemLookup,
): PullBatch {
  if (!Array.isArray(list)) {
    throw new UigfError("This file has no list of pulls.");
  }
  const shift = uidServer(uid).offset - offset;
  const pulls = list.map((item: unknown): Pull => {
    if (!isObject(item)) throw new UigfError("A pull in this file is broken.");
    if (text(item.uid) && text(item.uid) !== uid) {
      throw new UigfError("This file mixes pulls from different accounts.");
    }
    const id = item.id;
    if (!isPullId(id)) {
      throw new UigfError("A pull in this file has no valid ID.");
    }
    const time = readTime(item.time, shift);
    return { id, banner: readBanner(item), ...readItem(item, lookup), time };
  });
  const real = pulls.every(({ id, time }) => isGamePullId(id, time));
  return { uid, pulls: real ? pulls : withoutIds(pulls) };
}

/**
 * Some trackers number the pulls they have no ID for. Those would be saved a
 * second time once the real IDs arrive, so none of the file's IDs are used.
 */
function withoutIds(pulls: Pull[]): Pull[] {
  if (pulls.length > MAX_PULLS_WITHOUT_IDS) {
    throw new UigfError("This file has too many pulls.");
  }
  // Within one second, only the file's order says which came first.
  const [first, last] = [pulls[0], pulls[pulls.length - 1]];
  let newestFirst = first.time > last.time;
  if (first.time === last.time) {
    const real = pulls.filter(({ id, time }) => isGamePullId(id, time));
    newestFirst =
      real.length > 1 &&
      comparePullIds(real[0].id, real[real.length - 1].id) > 0;
  }
  const ordered = newestFirst ? pulls.toReversed() : [...pulls];
  return withMadeUpIds(
    ordered.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)),
  );
}

function readDocument(json: unknown, lookup?: ItemLookup): PullBatch[] {
  if (!isObject(json) || !isObject(json.info)) {
    throw new UigfError("This isn't a UIGF file.");
  }
  const { info } = json;

  if (/^v4\.\d+$/.test(text(info.version))) {
    if (json.hk4e === undefined) return [];
    if (!Array.isArray(json.hk4e)) {
      throw new UigfError("This file has no list of accounts.");
    }
    return json.hk4e.map((account: unknown) => {
      if (!isObject(account)) {
        throw new UigfError("An account in this file is broken.");
      }
      const uid = readUid(account.uid);
      return readAccount(
        uid,
        readOffset(account.timezone),
        account.list,
        lookup,
      );
    });
  }

  if (/^v(2\.[2-4]|3\.0)$/.test(text(info.uigf_version))) {
    const uid = readUid(info.uid);
    const offset =
      info.region_time_zone === undefined
        ? uidServer(uid).offset
        : readOffset(info.region_time_zone);
    return [readAccount(uid, offset, json.list, lookup)];
  }

  throw new UigfError("This UIGF version isn't supported.");
}

/** Read a UIGF document from file contents. Accounts without pulls are left out. */
export function parseUigfText(
  source: string,
  lookup?: ItemLookup,
): UigfParseResult {
  if (new TextEncoder().encode(source).length > MAX_UIGF_FILE_BYTES) {
    return TOO_LARGE;
  }
  let json: unknown;
  try {
    json = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, message: "This isn't a UIGF file." };
  }
  try {
    const accounts = readDocument(json, lookup).filter(
      (account) => account.pulls.length > 0,
    );
    return accounts.length > 0
      ? { ok: true, accounts }
      : { ok: false, message: "This file has no Genshin pulls." };
  } catch (error) {
    if (error instanceof UigfError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}
