/** Banners as UIGF and the game's history number them. 400 (the second character banner) is 301. */
export const WISH_BANNERS = {
  beginner: "100",
  standard: "200",
  character: "301",
  weapon: "302",
  chronicled: "500",
} as const;

export type WishBanner = (typeof WISH_BANNERS)[keyof typeof WISH_BANNERS];

export type Pull = {
  /** Up to 19 digits, past what a number holds. Always a string. */
  id: string;
  banner: WishBanner;
  /** Empty when the tracker that wrote the file didn't know the item. */
  itemId: string;
  rank: 3 | 4 | 5;
  /** `YYYY-MM-DD HH:mm:ss` on the account's game server. */
  time: string;
  /** Set when sources disagree on the time. `time` is then the earliest, this the latest. */
  latestTime?: string;
};

/** One read of one account: everything between its first and last pull on each banner. */
export type PullBatch = { uid: string; pulls: Pull[] };

/** Order two pull IDs, oldest first, without turning them into numbers. */
export function comparePullIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
