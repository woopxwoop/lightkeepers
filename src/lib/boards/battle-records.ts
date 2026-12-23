/** The characters owned in each season (ADR-0036): one list per game server, mode and season. */
import type { battleChronicleModes } from "#lib/boards/battle-chronicle.js";

export type BattleMode = (typeof battleChronicleModes)[number];

export function battleRecordKey(record: {
  server: string;
  mode: string;
  scheduleId: string;
}): string {
  return `${record.server}:${record.mode}:${record.scheduleId}`;
}

/** Characters owned, and when that was read. Null for lists saved without it. */
export type OwnedList = { characters: number[]; readAt: string | null };

/**
 * The owned characters to store with a season (ADR-0036, rule 6): the last list
 * read before the season ended, whichever arrives first. A list that lacks a
 * character used can't be this account's for that season, so it never counts.
 */
export function ownedForSeason(input: {
  used: number[];
  closes: string;
  /** The account's characters at `readAt`, or null when they weren't read. */
  owned: number[] | null;
  readAt: string;
  stored: OwnedList | null;
}): OwnedList | null {
  const { used, closes, owned, readAt } = input;
  const covers = (list: number[]) => used.every((id) => list.includes(id));

  const stored =
    input.stored && covers(input.stored.characters) ? input.stored : null;
  const open = Date.parse(readAt) < Date.parse(closes);
  if (!open || !owned || !covers(owned)) return stored;
  const newer =
    stored?.readAt && Date.parse(stored.readAt) > Date.parse(readAt);
  return newer ? stored : { characters: owned, readAt };
}
