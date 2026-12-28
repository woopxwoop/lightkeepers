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

/** Version 1.3's launch. UIGF 2.2 keeps lower IDs for trackers to make up. */
const FIRST_ID_SECOND = 1_612_303_200;
const TWO_DAYS_MS = 2 * 86_400_000;

/**
 * Whether the game could have given this ID to a pull at this time.
 *
 * The game's IDs start with a Unix time from shortly before the pull. Trackers
 * that lack the ID make one up, and such a pull would be saved a second time
 * once the real ID arrives. Version 1.3 introduced IDs, so an older pull can
 * only have one from then. Two days leave room for time zones.
 *
 * Calling a real ID made up loses nothing: the pull is kept, and matched by its
 * second and item instead (made-up-merge.ts).
 */
export function isGamePullId(id: string, time: string): boolean {
  if (id.length !== 19) return false;
  const second = Number(id.slice(0, 10));
  if (second < FIRST_ID_SECOND) return false;
  const madeAt = second * 1000;
  const pulledAt = Date.parse(`${time.replace(" ", "T")}Z`);
  return (
    madeAt > pulledAt - TWO_DAYS_MS &&
    madeAt < Math.max(pulledAt, FIRST_ID_SECOND * 1000) + TWO_DAYS_MS
  );
}
