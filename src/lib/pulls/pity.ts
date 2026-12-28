/**
 * Pity and guarantee for one banner, from saved pulls.
 *
 * A count is exact only when nothing can be missing between two 5-stars.
 * Otherwise it is a minimum, shown as "40+". What the rules or the history
 * can't settle is "unknown", never a guess.
 */
import { pullOutcome, type PullOutcome } from "#lib/pulls/featured.js";
import { WISH_BANNERS, type Pull, type WishBanner } from "#lib/pulls/pull.js";
import {
  completePositions,
  type Positions,
  type PullHistory,
} from "#lib/pulls/pull-history.js";

/** `exact: false` means at least this many. */
export type PullCount = { count: number; exact: boolean };

export type FiveStar = {
  pull: Pull;
  /** Pulls it took, this one included. */
  pity: PullCount;
  outcome: PullOutcome | null;
};

export type BannerPity = {
  /** Pulls since the last 5-star. */
  since: PullCount;
  /** Whether the next 5-star is sure to be featured. Null on banners that feature nobody. */
  guarantee: "guaranteed" | "not-guaranteed" | "unknown" | null;
  /** Newest first. */
  fiveStars: FiveStar[];
};

/** The pull that is always a 5-star. Null where no source confirms it. */
export const HARD_PITY: Record<WishBanner, number | null> = {
  [WISH_BANNERS.beginner]: null,
  [WISH_BANNERS.standard]: 90,
  [WISH_BANNERS.character]: 90,
  [WISH_BANNERS.weapon]: 80,
  [WISH_BANNERS.chronicled]: 90,
};

function guaranteeAfter(
  banner: WishBanner,
  last: FiveStar | undefined,
): BannerPity["guarantee"] {
  if (banner === WISH_BANNERS.standard || banner === WISH_BANNERS.beginner) {
    return null;
  }
  // Weapon and Chronicled guarantees depend on the chosen path and on Fate
  // Points that reset with the banner. Neither is in the history.
  if (banner !== WISH_BANNERS.character) return "unknown";
  if (last?.outcome === "off-banner") return "guaranteed";
  if (last?.outcome === "featured") return "not-guaranteed";
  return "unknown";
}

/** Null when the player has no saved pulls on this banner. */
export function bannerPity(
  history: PullHistory,
  banner: WishBanner,
): BannerPity | null {
  const { pulls, ranges } = completePositions(history, banner);
  if (pulls.length === 0) return null;

  const fiveStars: FiveStar[] = [];
  let since: PullCount = { count: 0, exact: false };
  let last: FiveStar | undefined;
  let range: Positions | undefined;
  for (const [i, pull] of pulls.entries()) {
    if (!range || i > range.to) {
      range = ranges.find(({ from, to }) => from <= i && i <= to);
      // Pulls may be missing before this one, 5-stars among them.
      since = { count: 0, exact: false };
      last = undefined;
    }
    since = { ...since, count: since.count + 1 };
    if (pull.rank === 5) {
      last = { pull, pity: since, outcome: pullOutcome(pull) };
      fiveStars.push(last);
      since = { count: 0, exact: true };
    }
  }

  return {
    since,
    guarantee: guaranteeAfter(banner, last),
    fiveStars: fiveStars.reverse(),
  };
}
