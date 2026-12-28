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

/** Nine digits, or ten on newer Asia accounts. */
export function isUid(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{8,9}$/.test(value);
}

/** The largest ID the database can hold. The game's are 19 digits and far below it. */
const MAX_PULL_ID = "9223372036854775807";

export function isPullId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[1-9]\d{0,18}$/.test(value) &&
    comparePullIds(value, MAX_PULL_ID) <= 0
  );
}

export function isItemId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,8}$/.test(value);
}

export function isBanner(value: unknown): value is WishBanner {
  return Object.values(WISH_BANNERS).some((banner) => banner === value);
}

/** A real date and time from this century, as `Pull.time` writes it. */
export function isPullTime(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return false;
  // Date.parse accepts February 30 and rolls it over.
  const ms = Date.parse(`${value.replace(" ", "T")}Z`);
  return !Number.isNaN(ms) && formatPullTime(ms) === value;
}

export function formatPullTime(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

/** Order two pull IDs, oldest first, without turning them into numbers. */
export function comparePullIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
