/**
 * Redemption codes that work now, from the pipeline's `genshin/data/codes.json`
 * (ADR-0046). `redemption-codes.example.json` is a real one.
 *
 * The file is cached on its way here, so it can hold codes that have ended.
 * Show only what `shownCodes()` returns for the current time.
 */

/** A file older than this shows no codes: the job that checks them has stopped. */
export const CODES_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export type CodeReward = {
  /** Game item ID. */
  id: number;
  name: string;
  /** `UI_ItemIcon_…`, for `assetUrl()`. */
  icon: string;
  count: number;
};

export type RedemptionCode = {
  /** Usually one. An account can claim only one of them. */
  codes: string[];
  region: "global" | "asia";
  /** Null when we don't trust what the source says. */
  rewards: CodeReward[] | null;
  /** ISO time, or null when nobody knows. */
  endsAt: string | null;
};

export type CodesFile = {
  format: 1;
  /** ISO time both sources last agreed, or null before the first upload. */
  updatedAt: string | null;
  codes: RedemptionCode[];
};

export const NO_CODES: CodesFile = { format: 1, updatedAt: null, codes: [] };

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null;
const isTime = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) &&
  !Number.isNaN(Date.parse(value));
const isFullList = (value: unknown, check: (item: unknown) => boolean) =>
  Array.isArray(value) && value.length > 0 && value.every(check);

const isReward = (value: unknown) =>
  isObject(value) &&
  Number.isSafeInteger(value.id) &&
  typeof value.name === "string" &&
  typeof value.icon === "string" &&
  /^UI_ItemIcon_\w+$/.test(value.icon) &&
  Number.isSafeInteger(value.count) &&
  (value.count as number) > 0;

const isCode = (value: unknown) =>
  isObject(value) &&
  // Codes go into the official redeem link, which takes only these.
  isFullList(
    value.codes,
    (code) => typeof code === "string" && /^[0-9A-Z]{1,30}$/.test(code),
  ) &&
  (value.region === "global" || value.region === "asia") &&
  (value.rewards === null || isFullList(value.rewards, isReward)) &&
  (value.endsAt === null || isTime(value.endsAt));

/** Throws on anything that isn't a whole, valid file. */
export function parseCodesFile(raw: unknown): CodesFile {
  if (
    !isObject(raw) ||
    raw.format !== 1 ||
    !isTime(raw.updatedAt) ||
    !Array.isArray(raw.codes) ||
    !raw.codes.every(isCode)
  ) {
    throw new Error("malformed codes file");
  }
  return raw as CodesFile;
}

/** The job that checks codes has stopped, so nothing in the file counts. */
export function isStale(file: CodesFile, now: number): boolean {
  return (
    file.updatedAt !== null &&
    now - Date.parse(file.updatedAt) >= CODES_MAX_AGE_MS
  );
}

/** The codes to show at `now`: not ended, and from a recent enough file. */
export function shownCodes(file: CodesFile, now: number): RedemptionCode[] {
  if (file.updatedAt === null || isStale(file, now)) return [];
  return file.codes.filter(
    ({ endsAt }) => endsAt === null || Date.parse(endsAt) > now,
  );
}
