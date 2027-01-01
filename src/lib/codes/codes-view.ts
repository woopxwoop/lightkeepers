/** What the codes sheet shows, worked out from the file and the time. */
import {
  shownCodes,
  type CodesFile,
  type RedemptionCode,
} from "./redemption-codes.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PRIMOGEM_ID = 201;

/** Unknown rewards never count. */
export function hasPrimogems(code: RedemptionCode): boolean {
  return code.rewards?.some(({ id }) => id === PRIMOGEM_ID) ?? false;
}

/**
 * Codes that work now: the `fresh` ones (new to this player) first, then
 * Primogems, then the ones that end soonest.
 */
export function sortedCodes(
  file: CodesFile,
  now: number,
  fresh: readonly string[] = [],
): RedemptionCode[] {
  const isFresh = ({ codes }: RedemptionCode) =>
    codes.some((code) => fresh.includes(code)) ? 0 : 1;
  const primogems = (code: RedemptionCode) => (hasPrimogems(code) ? 0 : 1);
  const end = ({ endsAt }: RedemptionCode) =>
    endsAt === null ? Number.MAX_VALUE : Date.parse(endsAt);
  return [...shownCodes(file, now)].sort(
    (a, b) =>
      isFresh(a) - isFresh(b) || primogems(a) - primogems(b) || end(a) - end(b),
  );
}

/**
 * "Ends Jan 15": the last day a code works, by the player's own calendar. One
 * that ends at midnight last works the day before.
 */
export function endsLabel(
  endsAt: string,
  now: number,
  timeZone?: string,
): string {
  const day = (time: number) =>
    new Date(time).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone,
    });
  const last = Date.parse(endsAt) - 1;
  const today = last - now < DAY && day(last) === day(now);
  return today ? "Ends today" : `Ends ${day(last)}`;
}

/** "Updated 40 min ago". */
export function updatedLabel(updatedAt: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(updatedAt)) / MINUTE);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes} min ago`;
  return `Updated ${Math.floor(minutes / 60)} h ago`;
}

/** The official page with the code filled in. The player still confirms. */
export function redeemUrl(code: string): string {
  return `https://genshin.hoyoverse.com/en/gift?code=${encodeURIComponent(code)}`;
}
