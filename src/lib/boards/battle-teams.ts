/**
 * The companion's battle upload (docs/sync-battle-records.md, version 2):
 * teams that beat a stage, for `user_battle_teams` (ADR-0034).
 */
import {
  gameServer,
  integer,
  object,
  ownedIds,
  rows,
  savedTeam,
  savedTime,
  scheduleId,
  type GameServer,
} from "#lib/boards/battle-chronicle.js";
import { stygianSeasonCloses } from "#lib/boards/stygian-seasons.js";

export type BattleTeam = {
  mode: "stygian";
  scheduleId: string;
  difficulty: number;
  stage: number;
  part: number;
  /** Ascending, so the same four in another order are the same team. */
  team: number[];
  travelerElement: string;
  /** How long the win took, when known. */
  seconds: number | null;
};

export type BattleTeamsUpload = {
  server: GameServer;
  readAt: string;
  /** Null when the companion couldn't tell. */
  owned: number[] | null;
  /** Each team once per stage. Only seasons in `seasons`. */
  teams: BattleTeam[];
  seasons: { mode: "stygian"; scheduleId: string; closes: string }[];
  unknownSeasons: string[];
};

const STYGIAN_DIFFICULTIES = 6;
const STYGIAN_FIGHTS = 3;
const MAX_SECONDS = 36_000;

function atMost(value: unknown, path: string, max: number) {
  const number = integer(value, path, 1);
  if (number > max) throw new Error(`Expected at most ${max} at ${path}.`);
  return number;
}

function stygianTeams(value: unknown): BattleTeam[] {
  return rows(value, "stygian").flatMap((run) => {
    const season = scheduleId(run.scheduleId);
    const difficulty = atMost(
      run.difficulty,
      "difficulty",
      STYGIAN_DIFFICULTIES,
    );
    const teams = rows(run.fights, "fights").map((fight) => {
      const { team, travelerElement = "" } = savedTeam(fight);
      if (!team.length || new Set(team).size !== team.length)
        throw new Error("Invalid Stygian team.");
      return {
        mode: "stygian" as const,
        scheduleId: season,
        difficulty,
        stage: atMost(fight.fight, "fight", STYGIAN_FIGHTS),
        part: 0,
        team: team.sort((a, b) => a - b),
        travelerElement,
        seconds:
          fight.seconds === undefined
            ? null
            : atMost(fight.seconds, "seconds", MAX_SECONDS),
      };
    });
    if (
      !teams.length ||
      new Set(teams.map((t) => t.stage)).size !== teams.length
    )
      throw new Error("Invalid Stygian fights.");
    return teams;
  });
}

/** Throws when anything is invalid, so an upload saves whole or not at all. */
export function battleTeamsUpload(value: unknown): BattleTeamsUpload {
  const root = object(value, "upload");
  if (root.version !== 2) throw new Error("Unknown version.");
  const server = gameServer(root.server);

  const seasons = new Map<string, BattleTeamsUpload["seasons"][number]>();
  const unknown = new Set<string>();
  // One INSERT can't touch the same row twice, so repeats keep the fastest.
  const teams = new Map<string, BattleTeam>();
  for (const team of stygianTeams(root.stygian)) {
    const { mode, scheduleId } = team;
    const closes = stygianSeasonCloses(scheduleId, server);
    if (!closes) {
      unknown.add(scheduleId);
      continue;
    }
    seasons.set(scheduleId, { mode, scheduleId, closes });
    const { seconds, ...same } = team;
    const key = JSON.stringify(same);
    const before = teams.get(key)?.seconds ?? Infinity;
    const best = Math.min(before, seconds ?? Infinity);
    teams.set(key, { ...same, seconds: best === Infinity ? null : best });
  }

  return {
    server,
    readAt: savedTime(root.readAt, "readAt"),
    owned:
      root.ownedCharacterIds === undefined
        ? null
        : ownedIds(root.ownedCharacterIds),
    teams: [...teams.values()],
    seasons: [...seasons.values()],
    unknownSeasons: [...unknown],
  };
}
