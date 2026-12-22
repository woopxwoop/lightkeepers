/** Checks a Battle Chronicle refresh before it is saved (ADR-0034). */
import { error } from "@sveltejs/kit";
import {
  battleChronicleImportPayload,
  type BattleChroniclePayload,
} from "#lib/boards/battle-chronicle.js";
import { battleRecords } from "#lib/boards/battle-records.js";
import { battleTeamsUpload } from "#lib/boards/battle-teams.js";
import type { TheaterSeason } from "#lib/types/theater.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longer than the longest season and the gap after it, either way from now. */
const SEASON_WINDOW_MS = 120 * DAY_MS;
/** HoYoLAB shows the current and the previous season. */
const MAX_SEASONS = 2;
/** A full Lunar run has 12: ten acts and two Arcana Challenges. */
const MAX_THEATER_FIGHTS = 20;

function requireDistinct(values: (number | string)[], max: number) {
  if (values.length > max || new Set(values).size !== values.length)
    throw new Error("More fights than a real run has.");
}

/** Throws on what no real refresh contains. It can't tell every fake. */
function checkPlausible(refresh: BattleChroniclePayload, now: number) {
  const { abyss, theater, stygian } = refresh;
  for (const { seasons } of [abyss, theater, stygian]) {
    if (seasons.length > MAX_SEASONS) throw new Error("Too many seasons.");
    for (const { closes } of seasons) {
      if (Math.abs(Date.parse(closes) - now) > SEASON_WINDOW_MS)
        throw new Error("Not a current or previous season.");
    }
  }

  const teams: number[][] = [];
  for (const { floors } of abyss.seasons) {
    requireDistinct(
      floors.map((f) => f.floor),
      12,
    );
    for (const { chambers } of floors) {
      requireDistinct(
        chambers.map((c) => c.chamber),
        3,
      );
      for (const { halves } of chambers) {
        requireDistinct(
          halves.map((h) => h.half),
          2,
        );
        teams.push(...halves.map((h) => h.team));
      }
    }
  }
  for (const { fights } of theater.seasons) {
    requireDistinct(
      fights.map((f) => `${f.act}:${f.tarotBout}`),
      MAX_THEATER_FIGHTS,
    );
    teams.push(...fights.map((f) => f.team));
  }
  for (const { bosses } of stygian.seasons) {
    requireDistinct(
      bosses.map((b) => b.monsterId),
      3,
    );
    teams.push(...bosses.map((b) => b.team));
  }
  for (const team of teams) requireDistinct(team, 4);
}

/** The records to save from a refresh file, or a 400. */
export function requireBattleRefresh(value: unknown, now = Date.now()) {
  try {
    const refresh = battleChronicleImportPayload(value);
    checkPlausible(refresh, now);
    return {
      records: battleRecords(refresh),
      owned: refresh.ownedCharacterIds,
      refreshedAt: refresh.refreshedAt,
    };
  } catch {
    throw error(400, "Invalid battle records.");
  }
}

/** The teams to save from a version 2 upload, or a 400. */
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
