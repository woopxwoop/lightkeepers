/**
 * Whether a 5-star was the featured one. The game's history doesn't say, so
 * this works backwards: an item outside the standard pool can only come from
 * its own banner, and a standard one is a loss unless it was featured then.
 *
 * Update when a 5-star joins the standard pool, or a standard one gets a
 * featured banner. Until then its pulls are judged wrongly. Dates checked
 * through 2027-01-05 (version 7.3) against two lists that agree:
 * https://github.com/MadeBaruna/paimon-moe/blob/main/src/data/banners.js
 * https://github.com/wangdage12/Snap.Metadata
 */
import { WISH_BANNERS, type Pull } from "#lib/pulls/pull.js";

export type PullOutcome = "featured" | "off-banner" | "unknown";

type Window = readonly [firstDay: string, lastDay: string];

/** Standard 5-star characters, with the days each was featured. */
const STANDARD_CHARACTERS: Record<string, readonly Window[]> = {
  "10000003": [], // Jean
  "10000016": [], // Diluc
  "10000035": [], // Qiqi
  "10000041": [], // Mona
  "10000042": [["2021-02-17", "2021-03-02"]], // Keqing
  "10000069": [["2022-08-24", "2022-09-09"]], // Tighnari
  "10000079": [["2023-03-01", "2023-03-21"]], // Dehya
  "10000109": [["2025-02-12", "2025-03-04"]], // Yumemizuki Mizuki
};

/** Standard 5-star weapons, with the days each was featured. */
const STANDARD_WEAPONS: Record<string, readonly Window[]> = {
  // Aquila Favonia
  "11501": [
    ["2020-09-28", "2020-10-18"],
    ["2021-05-18", "2021-06-08"],
  ],
  // Skyward Blade
  "11502": [
    ["2021-03-17", "2021-04-06"],
    ["2021-08-10", "2021-08-31"],
  ],
  // Skyward Pride
  "12501": [
    ["2021-01-12", "2021-02-02"],
    ["2021-06-09", "2021-06-29"],
  ],
  // Wolf's Gravestone
  "12502": [
    ["2020-10-20", "2020-11-10"],
    ["2021-02-23", "2021-03-16"],
  ],
  // Skyward Spine
  "13502": [["2021-07-21", "2021-08-10"]],
  // Primordial Jade Winged-Spear
  "13505": [
    ["2021-02-03", "2021-02-23"],
    ["2022-01-05", "2022-01-25"],
    ["2022-05-31", "2022-06-21"],
    ["2023-01-18", "2023-02-07"],
    ["2024-02-20", "2024-03-12"],
  ],
  // Skyward Atlas
  "14501": [
    ["2020-12-23", "2021-01-12"],
    ["2021-06-29", "2021-07-20"],
  ],
  // Lost Prayer to the Sacred Winds
  "14502": [
    ["2020-10-20", "2020-11-10"],
    ["2021-04-06", "2021-04-27"],
    ["2021-06-09", "2021-06-29"],
    ["2022-07-13", "2022-08-02"],
    ["2023-07-05", "2023-07-25"],
  ],
  // Skyward Harp
  "15501": [
    ["2020-11-11", "2020-12-01"],
    ["2021-04-06", "2021-04-27"],
    ["2021-12-14", "2022-01-04"],
  ],
  // Amos' Bow
  "15502": [
    ["2020-09-28", "2020-10-18"],
    ["2021-01-12", "2021-02-02"],
    ["2022-01-25", "2022-02-15"],
    ["2022-09-09", "2022-09-27"],
    ["2023-05-02", "2023-05-23"],
  ],
};

const DAY_MS = 86_400_000;

/** Banners change at different hours on each server, so the days around a change are unknown. */
function featuredThen(windows: readonly Window[], time: string): PullOutcome {
  const day = Date.parse(time.slice(0, 10));
  for (const [first, last] of windows) {
    const start = Date.parse(first);
    const end = Date.parse(last);
    if (day > start + DAY_MS && day < end - DAY_MS) return "featured";
    if (day >= start - DAY_MS && day <= end + DAY_MS) return "unknown";
  }
  return "off-banner";
}

/** Judge a 5-star. Null on banners that feature nobody. */
export function pullOutcome(
  pull: Pick<Pull, "banner" | "itemId" | "time" | "latestTime">,
): PullOutcome | null {
  const { banner, itemId, time, latestTime = time } = pull;
  if (banner === WISH_BANNERS.standard || banner === WISH_BANNERS.beginner) {
    return null;
  }
  // Chronicled Wish depends on the path the player chose, which isn't in the history.
  if (banner === WISH_BANNERS.chronicled) return "unknown";

  const character = banner === WISH_BANNERS.character;
  if (!(character ? /^1\d{7}$/ : /^1\d5\d{2}$/).test(itemId)) return "unknown";
  const standard = character ? STANDARD_CHARACTERS : STANDARD_WEAPONS;
  const windows = standard[itemId];
  if (!windows) return "featured";
  const outcome = featuredThen(windows, time);
  return outcome === featuredThen(windows, latestTime) ? outcome : "unknown";
}
