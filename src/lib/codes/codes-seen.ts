/** Which codes this browser already knows, and so which ones are new. */
import { hasPrimogems } from "./codes-view.js";
import {
  isStale,
  shownCodes,
  type CodesFile,
  type RedemptionCode,
} from "./redemption-codes.js";

const KNOWN_CODES_KEY = "knownRedemptionCodes";

/** What the Codes button says is new. */
export type NewCodes = {
  count: number;
  /** One of them surely gives Primogems, in every region. */
  primogems: boolean;
};

/** Null before the first visit that saw a good file, or without storage. */
export function readKnownCodes(): string[] | null {
  try {
    const known: unknown = JSON.parse(
      localStorage.getItem(KNOWN_CODES_KEY) ?? "null",
    );
    return Array.isArray(known) && known.every((c) => typeof c === "string")
      ? known
      : null;
  } catch {
    return null;
  }
}

/** Codes stay known after they leave the file, in case they come back. */
export function rememberCodes(file: CodesFile, now: number): void {
  // An empty placeholder or an old file says nothing about what works now.
  if (file.updatedAt === null || isStale(file, now)) return;
  const known = new Set(readKnownCodes());
  for (const { codes } of shownCodes(file, now))
    for (const code of codes) known.add(code);
  try {
    localStorage.setItem(KNOWN_CODES_KEY, JSON.stringify([...known]));
  } catch {
    // Storage is blocked or full: no marks, or this one shows again.
  }
}

/** Working claims with no known code. On a first visit nothing is new. */
export function findNewCodes(
  file: CodesFile,
  now: number,
  known: readonly string[] | null,
): RedemptionCode[] {
  if (known === null) return [];
  return shownCodes(file, now).filter(
    ({ codes }) => !codes.some((code) => known.includes(code)),
  );
}

export function summarizeNewCodes(
  codes: readonly RedemptionCode[],
): NewCodes | null {
  if (codes.length === 0) return null;
  return {
    count: codes.length,
    // Most players can't claim an Asia code, so it never promises Primogems.
    primogems: codes.some(
      (code) => code.region === "global" && hasPrimogems(code),
    ),
  };
}

/** "Codes, 2 new codes, Primogems included", for the buttons with the mark. */
export function newCodesLabel(button: string, news: NewCodes | null): string {
  if (!news) return button;
  const count = news.count === 1 ? "new code" : `${news.count} new codes`;
  return `${button}, ${count}${news.primogems ? ", Primogems included" : ""}`;
}
