/**
 * Save a companion app's capture of the game to a user's roster row
 * (ADR-0028). A capture is the whole account, so it goes through the same
 * GOOD import as Settings and replaces what the game knows. Stored entries
 * for characters the catalog doesn't list are kept.
 *
 * No `$env` imports: the route passes `rosterDoc`, tests pass a fake table.
 */

import { isDeepStrictEqual } from "node:util";
import type {
  Character,
  InventoryArtifact,
  InventoryWeapon,
} from "#lib/definitions.js";
import {
  applyGoodRoster,
  type GoodCharacterRecord,
} from "#lib/roster/good-import.js";
import { parseGoalsState } from "#lib/planner/calculator-goals.js";
import { goalsAfterRoster } from "#lib/planner/goals-from-roster.js";
import type {
  AccountDocRead,
  AccountDocWrite,
  BaseRev,
} from "#lib/server/account-doc.js";
import type { Achievements } from "#lib/server/user-achievements.js";
import {
  parseRosterDoc,
  rosterDocOf,
  rosterOwnedFrom,
  type RosterDoc,
} from "#lib/sync/roster-doc.js";

export type Capture = {
  characters: ReadonlyMap<string, GoodCharacterRecord>;
  weapons: InventoryWeapon[];
  artifacts: InventoryArtifact[];
  /** Null when the capture had none, which leaves the stored ones alone. */
  achievements: Achievements | null;
};

/** The part of `accountDocTable(...)` this module uses. */
export type CaptureTable = {
  read(userId: string, column: string): Promise<AccountDocRead>;
  write(
    userId: string,
    columns: Record<string, unknown>,
    baseRev: BaseRev,
  ): Promise<AccountDocWrite>;
};

export type CaptureSave = {
  /** False when the stored copy already matched; nothing was written. */
  changed: boolean;
  error: unknown;
};

/** Same bound as `writeLegacy` in `account-doc.ts`. */
const WRITE_ATTEMPTS = 5;

/** The roster after a capture, starting from the stored one. */
export function rosterAfterCapture(
  catalog: Character[],
  characters: Capture["characters"],
  stored: RosterDoc,
): RosterDoc {
  const owned = rosterOwnedFrom(catalog, stored);
  return rosterDocOf(applyGoodRoster(owned, characters), stored);
}

/**
 * Whether the stored inventory at `rev` is already the captured one. Each
 * column is its own read, so a save in between could pair one copy's roster
 * with another's gear. That is no match: the write then conflicts and retries.
 */
async function inventoryMatches(
  table: CaptureTable,
  userId: string,
  capture: Capture,
  rev: BaseRev,
): Promise<{ matches: boolean; error: unknown }> {
  const weapons = await table.read(userId, "weapons");
  if (weapons.error) return { matches: false, error: weapons.error };
  const artifacts = await table.read(userId, "artifacts");
  return {
    matches:
      weapons.rev === rev &&
      artifacts.rev === rev &&
      isDeepStrictEqual(weapons.data, capture.weapons) &&
      isDeepStrictEqual(artifacts.data, capture.artifacts),
    error: artifacts.error,
  };
}

/**
 * Compare-and-swap on the revision the roster was read at, so a save from the
 * site in between is read again rather than half overwritten. An identical
 * capture writes nothing: moving the revision would make an open tab with
 * unsaved edits ask about a copy that hasn't changed.
 */
export async function saveCapture(
  table: CaptureTable,
  input: { userId: string; catalog: Character[]; capture: Capture },
): Promise<CaptureSave> {
  const { userId, catalog, capture } = input;
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await table.read(userId, "roster");
    if (current.error) return { changed: false, error: current.error };
    const stored = parseRosterDoc(current.data);
    const roster = rosterAfterCapture(catalog, capture.characters, stored);

    if (current.rev !== null && isDeepStrictEqual(stored, roster)) {
      const same = await inventoryMatches(table, userId, capture, current.rev);
      if (same.error) return { changed: false, error: same.error };
      if (same.matches) return { changed: false, error: null };
    }

    const { weapons, artifacts } = capture;
    const result = await table.write(
      userId,
      { roster, weapons, artifacts },
      current.rev,
    );
    if (result.status === "written") return { changed: true, error: null };
    if (result.status === "error") {
      return { changed: false, error: result.error };
    }
  }
  return {
    changed: false,
    error: new Error("capture upload kept losing to other saves"),
  };
}

/**
 * Bring the user's character goals up to the captured levels. Runs on every
 * upload, also when the roster already matched, so a try that failed here is
 * made up for by the next one.
 */
export async function saveCaptureGoals(
  table: CaptureTable,
  input: { userId: string; catalog: Character[]; capture: Capture },
): Promise<CaptureSave> {
  const { userId, catalog, capture } = input;
  const roster = applyGoodRoster(
    rosterOwnedFrom(catalog, []),
    capture.characters,
  );
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const current = await table.read(userId, "goals");
    if (current.error) return { changed: false, error: current.error };
    const stored = parseGoalsState({ goals: current.data });
    const raised = goalsAfterRoster(stored, roster);
    if (raised === stored) return { changed: false, error: null };

    const { goals } = raised;
    const result = await table.write(userId, { goals }, current.rev);
    if (result.status === "written") return { changed: true, error: null };
    if (result.status === "error") {
      return { changed: false, error: result.error };
    }
  }
  return {
    changed: false,
    error: new Error("capture goals kept losing to other saves"),
  };
}
