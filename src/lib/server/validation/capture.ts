/**
 * Validator for `POST /api/sync/upload`: a GOOD file holding the whole
 * account. Keys other than the three lists are ignored, so profile, progress
 * or account data in the file is never kept.
 */
import { error } from "@sveltejs/kit";
import type { Character } from "#lib/definitions.js";
import { parseGoodRoster } from "#lib/roster/good-import.js";
import {
  rosterAfterCapture,
  type Capture,
} from "#lib/server/capture-upload.js";
import {
  requireInventoryArtifacts,
  requireInventoryWeapons,
  requireRosterEntries,
} from "#lib/server/validation/roster.js";

const LISTS = ["characters", "weapons", "artifacts"] as const;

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
  }
  // The import adds a level 1 character for a weapon whose holder isn't
  // listed, so a file with no characters is refused before weapons count.
  const listed = parseGoodRoster({ ...body, weapons: [], artifacts: [] });
  if (!listed.ok) throw error(400, listed.message);
  const parsed = parseGoodRoster(body);
  if (!parsed.ok) throw error(400, parsed.message);

  for (const list of ["weapons", "artifacts"] as const) {
    if ((body[list] as unknown[]).length > 0 && parsed[list].length === 0) {
      throw error(400, `No readable ${list}.`);
    }
  }
  const roster = rosterAfterCapture(catalog, parsed.characters, []);
  if (!roster.some((entry) => entry.isOwned)) {
    throw error(400, "No known characters.");
  }
  requireRosterEntries(roster);
  return {
    characters: parsed.characters,
    weapons: requireInventoryWeapons(parsed.weapons),
    artifacts: requireInventoryArtifacts(parsed.artifacts),
  };
}
