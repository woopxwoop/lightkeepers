/** What the pull history page shows, from saved histories. */
import type { PullItem, PullItems } from "#lib/pulls/pull-items.js";
import type { PullHistory } from "#lib/pulls/pull-history.js";
import {
  bannerPity,
  HARD_PITY,
  type BannerPity,
  type PullCount,
} from "#lib/pulls/pity.js";
import { WISH_BANNERS, type Pull, type WishBanner } from "#lib/pulls/pull.js";
import { isUid, uidServer } from "#lib/pulls/uid.js";

const LANES: readonly { banner: WishBanner; title: string }[] = [
  { banner: WISH_BANNERS.character, title: "Character" },
  { banner: WISH_BANNERS.weapon, title: "Weapon" },
  { banner: WISH_BANNERS.standard, title: "Standard" },
  { banner: WISH_BANNERS.chronicled, title: "Chronicled" },
  { banner: WISH_BANNERS.beginner, title: "Beginner" },
];

export type NextPull = {
  /** Pulls since the last 5-star, "40+" when some may be missing. */
  count: string;
  max: number;
  /** How full the plate is, 0 to 1. */
  part: number;
  guarantee: string;
};

export type PastPull = {
  id: string;
  /** Null when the tracker or the site doesn't know the item. */
  item: PullItem | null;
  pity: string;
  date: string;
  offBanner: boolean;
};

export type PullLane = {
  banner: WishBanner;
  title: string;
  /** Null on the beginner banner, which ends. */
  next: NextPull | null;
  /** 5-stars, newest first. */
  past: PastPull[];
};

const GUARANTEE: Record<NonNullable<BannerPity["guarantee"]>, string> = {
  guaranteed: "Guaranteed",
  "not-guaranteed": "Not guaranteed",
  unknown: "Guarantee unknown",
};

export function pullCountText({ count, exact }: PullCount): string {
  return exact ? String(count) : `${count}+`;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "Dec 9" this year, "Dec 2025" before. `time` is on the server's clock. */
export function pullDate(time: string, now: Date): string {
  const [year, month, day] = time.slice(0, 10).split("-").map(Number);
  const name = MONTHS[month - 1];
  return year === now.getFullYear() ? `${name} ${day}` : `${name} ${year}`;
}

/** "Jan 2025 – Dec 2026", or one month. */
export function pullSpan(pulls: readonly Pull[]): string {
  const times = pulls.map((pull) => pull.time).sort();
  const month = (time = "") =>
    `${MONTHS[Number(time.slice(5, 7)) - 1]} ${time.slice(0, 4)}`;
  const from = month(times[0]);
  const to = month(times.at(-1));
  return from === to ? from : `${from} – ${to}`;
}

/** The banners this account has pulls on. The beginner one only if it gave a 5-star. */
export function pullLanes(
  history: PullHistory,
  items: PullItems,
  now: Date,
): PullLane[] {
  return LANES.flatMap(({ banner, title }): PullLane[] => {
    const pity = bannerPity(history, banner);
    if (!pity) return [];
    const max = HARD_PITY[banner];
    if (max === null && pity.fiveStars.length === 0) return [];
    return [
      {
        banner,
        title,
        next: max === null ? null : nextPull(pity, max),
        past: pity.fiveStars.map(({ pull, pity: count, outcome }) => ({
          id: pull.id,
          item: items.get(pull.itemId) ?? null,
          pity: pullCountText(count),
          date: pullDate(pull.time, now),
          offBanner: outcome === "off-banner",
        })),
      },
    ];
  });
}

function nextPull({ since, guarantee }: BannerPity, max: number): NextPull {
  return {
    count: pullCountText(since),
    max,
    part: Math.min(1, since.count / max),
    guarantee: guarantee ? GUARANTEE[guarantee] : "",
  };
}

/** One option per account, by server. The UID only tells two on one server apart. */
export function accountOptions(
  uids: readonly string[],
): { value: string; label: string }[] {
  const names = uids.map((uid) =>
    // The database takes more than `isUid` does.
    isUid(uid) ? uidServer(uid).name : "Unknown server",
  );
  return uids.map((uid, i) => {
    const alone = names.filter((name) => name === names[i]).length === 1;
    return { value: uid, label: alone ? names[i] : `${names[i]} ${uid}` };
  });
}
