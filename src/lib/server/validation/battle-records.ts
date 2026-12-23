/** Checks the companion's battle upload before it is saved (ADR-0036). */
import { error } from "@sveltejs/kit";
import { battleTeamsUpload } from "#lib/boards/battle-teams.js";
import type { TheaterSeason } from "#lib/types/theater.js";

/** The teams to save from an upload, or a 400. */
export function requireBattleTeams(
  value: unknown,
  theaterSeasons: TheaterSeason[],
) {
  try {
    return battleTeamsUpload(value, theaterSeasons);
  } catch {
    throw error(400, "Invalid battle records.");
  }
}
