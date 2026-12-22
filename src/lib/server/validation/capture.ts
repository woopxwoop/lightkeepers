/**
 * Validator for `POST /api/sync/upload`: a GOOD file holding the whole
 * account, and optionally the player's achievements. Other keys are ignored, so
 * profile or account data in the file is never kept.
 */
import { error } from "@sveltejs/kit";
import type { Character } from "#lib/definitions.js";
import { parseGoodRoster } from "#lib/roster/good-import.js";
import {
  rosterAfterCapture,
  type Capture,
} from "#lib/server/capture-upload.js";
import { requireAchievements } from "#lib/server/validation/achievements.js";
import {
  requireInventoryArtifacts,
  requireInventoryWeapons,
  requireRosterEntries,
} from "#lib/server/validation/roster.js";

const LISTS = ["characters", "weapons", "artifacts"] as const;

const NUMBERS = {
  characters: ["level", "constellation", "ascension"],
  weapons: ["level", "ascension", "refinement"],
  artifacts: ["level", "rarity"],
} as const;

function requireNumbers(row: unknown, keys: readonly string[], name: string) {
  const values = (row ?? {}) as Record<string, unknown>;
  for (const key of keys) {
    if (!Number.isFinite(values[key])) {
      throw error(400, `${name}: ${key} must be a number.`);
    }
  }
}

/**
 * The import reads a bad or missing number as the lowest value. That suits a
 * file a player picks, but here it would replace real levels unseen.
 */
function requireCaptureNumbers(
  body: Record<string, unknown>,
  list: (typeof LISTS)[number],
): void {
  for (const row of body[list] as (Record<string, unknown> | null)[]) {
    requireNumbers(row, NUMBERS[list], list);
    if (list === "characters") {
      const talent = row?.talent as Record<string, unknown> | undefined;
      const auto = talent?.auto ?? talent?.normal;
      requireNumbers({ ...talent, auto }, ["auto", "skill", "burst"], "talent");
    }
    if (list === "artifacts") {
      for (const key of ["substats", "unactivatedSubstats"]) {
        const stats = row?.[key];
        if (!Array.isArray(stats)) continue;
        for (const stat of stats) requireNumbers(stat, ["value"], key);
      }
    }
  }
}

/**
 * Require all three lists: a missing or unreadable one would otherwise clear
 * what is stored. The catalog check does the same for characters, since a file
 * naming none the site knows would mark every character as not owned.
 */
export function requireCapture(
  body: Record<string, unknown>,
  catalog: Character[],
): Capture {
  for (const list of LISTS) {
    if (!Array.isArray(body[list])) throw error(400, `${list} must be a list.`);
    requireCaptureNumbers(body, list);
  }
  // The import adds a level 1 character for a weapon whose holder isn't
  // listed, so the characters are checked before weapons count.
  const listed = parseGoodRoster({ ...body, weapons: [], artifacts: [] });
  if (!listed.ok) throw error(400, listed.message);
  const known = rosterAfterCapture(catalog, listed.characters, []);
  if (!known.some((entry) => entry.isOwned)) {
    throw error(400, "No known characters.");
  }
  const parsed = parseGoodRoster(body);
  if (!parsed.ok) throw error(400, parsed.message);

  for (const list of ["weapons", "artifacts"] as const) {
    if ((body[list] as unknown[]).length > 0 && parsed[list].length === 0) {
      throw error(400, `No readable ${list}.`);
    }
  }
  requireRosterEntries(rosterAfterCapture(catalog, parsed.characters, []));
  return {
    characters: parsed.characters,
    weapons: requireInventoryWeapons(parsed.weapons),
    artifacts: requireInventoryArtifacts(parsed.artifacts),
    achievements: requireAchievements(body.achievements),
  };
}
