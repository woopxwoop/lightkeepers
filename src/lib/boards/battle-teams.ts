/**
 * The companion's battle upload (docs/sync-battle-records.md, version 2):
 * teams that beat a stage, for `user_battle_teams` (ADR-0036).
 */
import { abyssChamber } from "#lib/boards/abyss-seasons.js";
import {
  flag,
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
import type { BattleMode } from "#lib/boards/battle-records.js";
import { stygianSeasonCloses } from "#lib/boards/stygian-seasons.js";
import type { TheaterSeason } from "#lib/types/theater.js";

export type BattleTeam = {
  mode: BattleMode;
  scheduleId: string;
  /** 0 for Abyss, which has none. */
  difficulty: number;
  /** Stygian: the fight. Theater: the stage id. Abyss: the chamber's level id. */
  stage: number;
  /** Theater: the act, or 0 for an Arcana Challenge. Abyss: the half. */
  part: number;
  /** Ascending, so the same four in another order are the same team. */
  team: number[];
  travelerElement: string;
  /** Theater: 1 with the Stella, else 0. Abyss: stars. Stygian: null. */
  result: number | null;
  /** How long the win took, when known. */
  seconds: number | null;
};

export type StygianRecord = {
  kind: "stygian-v1";
  readAt: string;
  // A repeated season has no unambiguous run.
  run: {
    difficulty: number;
    fights: Pick<
      BattleTeam,
      "stage" | "team" | "travelerElement" | "seconds"
    >[];
  } | null;
};

type Season = {
  record?: StygianRecord;
  mode: BattleMode;
  scheduleId: string;
  /** Null for Theater, which keeps no owned characters. */
  closes: string | null;
};

/** One Theater fight or Abyss chamber, in the order sent. */
type Win = {
  /** False when the site doesn't know its season or stage yet. */
  known: boolean;
  characters: number[];
};

export type BattleTeamsUpload = {
  server: GameServer;
  readAt: string;
  /** Null when the companion couldn't tell. */
  owned: number[] | null;
  /** Each team once per stage. Only seasons in `seasons`. */
  teams: BattleTeam[];
  seasons: Season[];
  /** Stygian's. The other modes' wins are in `wins`. */
  unknownSeasons: string[];
  wins: Record<"theater" | "abyss", Win[]>;
};

const STYGIAN_DIFFICULTIES = 6;
const STYGIAN_FIGHTS = 3;
const THEATER_ACTS = 20;
const ABYSS_CHAMBERS = 3;
const MAX_STARS = 3;
const MAX_SECONDS = 36_000;

function atMost(value: unknown, path: string, max: number, min = 1) {
  const number = integer(value, path, min);
  if (number > max) throw new Error(`Expected at most ${max} at ${path}.`);
  return number;
}

/** What every fight has: a team that won, and maybe its time. */
function fightTeam(fight: Record<string, unknown>) {
  const { team, travelerElement = "" } = savedTeam(fight);
  if (!team.length || new Set(team).size !== team.length)
    throw new Error("Invalid team.");
  return {
    team: team.sort((a, b) => a - b),
    travelerElement,
    seconds:
      fight.seconds === undefined
        ? null
        : atMost(fight.seconds, "seconds", MAX_SECONDS),
  };
}

function stygianTeams(value: unknown): BattleTeam[][] {
  return rows(value, "stygian").map((run) => {
    const season = scheduleId(run.scheduleId);
    const difficulty = atMost(
      run.difficulty,
      "difficulty",
      STYGIAN_DIFFICULTIES,
    );
    const teams = rows(run.fights, "fights").map((fight) => ({
      mode: "stygian" as const,
      scheduleId: season,
      difficulty,
      stage: atMost(fight.fight, "fight", STYGIAN_FIGHTS),
      part: 0,
      ...fightTeam(fight),
      result: null,
    }));
    if (
      !teams.length ||
      new Set(teams.map((t) => t.stage)).size !== teams.length
    )
      throw new Error("Invalid Stygian fights.");
    return teams;
  });
}

type ReadWin = { win: Win; season?: Season; teams: BattleTeam[] };

/**
 * The difficulty and part of a Theater fight, or undefined unless the season
 * file has that stage in that place. This also catches numbers the companion
 * misread after a game update.
 */
function theaterStage(
  seasons: TheaterSeason[],
  fight: { season: string; difficultyId: number; stageId: number; act: number },
) {
  const difficulty = seasons
    .find((s) => String(s.seasonId) === fight.season)
    ?.difficulties.find((d) => d.difficultyId === fight.difficultyId);
  // An Arcana Challenge can be taken on in different acts, so it has none.
  const stages = fight.act
    ? difficulty?.acts.find((a) => a.act === fight.act)?.stages
    : difficulty?.arcana.map((a) => a.stage);
  return stages?.some((s) => s.id === fight.stageId)
    ? difficulty!.difficulty
    : undefined;
}

function theaterWins(value: unknown, seasons: TheaterSeason[]): ReadWin[] {
  return rows(value, "theater").map((fight) => {
    const season = scheduleId(fight.scheduleId);
    const difficultyId = integer(fight.difficultyId, "difficultyId", 1);
    const stageId = integer(fight.stageId, "stageId", 1);
    const act =
      fight.act === undefined ? 0 : atMost(fight.act, "act", THEATER_ACTS);
    const result = flag(fight.stella, "stella") ? 1 : 0;
    const team = fightTeam(fight);
    const difficulty = theaterStage(seasons, {
      season,
      difficultyId,
      stageId,
      act,
    });
    const win = { known: difficulty !== undefined, characters: team.team };
    if (difficulty === undefined) return { win, teams: [] };
    const mode = "theater" as const;
    return {
      win,
      season: { mode, scheduleId: season, closes: null },
      teams: [
        {
          mode,
          scheduleId: season,
          difficulty,
          stage: stageId,
          part: act,
          ...team,
          result,
        },
      ],
    };
  });
}

function abyssWins(value: unknown, server: GameServer): ReadWin[] {
  return rows(value, "abyss").map((entry) => {
    const chamber = abyssChamber({
      floorId: integer(entry.floorId, "floorId", 1),
      chamber: atMost(entry.chamber, "chamber", ABYSS_CHAMBERS),
      wonAt: savedTime(entry.wonAt, "wonAt"),
      server,
    });
    const result = atMost(entry.stars, "stars", MAX_STARS, 0);
    const halves = rows(entry.halves, "halves").map((half) => ({
      part: atMost(half.half, "half", 2),
      ...fightTeam(half),
    }));
    const characters = halves.flatMap((h) => h.team);
    if (
      !halves.length ||
      new Set(halves.map((h) => h.part)).size !== halves.length ||
      new Set(characters).size !== characters.length
    )
      throw new Error("Invalid Abyss halves.");
    const win = { known: chamber !== undefined, characters };
    if (!chamber) return { win, teams: [] };
    const { scheduleId, closes, stage } = chamber;
    const mode = "abyss" as const;
    return {
      win,
      season: { mode, scheduleId, closes },
      teams: halves.map((half) => ({
        mode,
        scheduleId,
        difficulty: 0,
        stage,
        ...half,
        result,
      })),
    };
  });
}

/** The better of two, where null means not known. */
function better(
  pick: (...values: number[]) => number,
  a: number | null,
  b: number | null,
) {
  return a === null ? b : b === null ? a : pick(a, b);
}

/**
 * Throws when anything is invalid, so an upload saves whole or not at all.
 * Theater wins are looked up in `theaterSeasons`, the pipeline's season file.
 */
export function battleTeamsUpload(
  value: unknown,
  theaterSeasons: TheaterSeason[],
): BattleTeamsUpload {
  const root = object(value, "upload");
  if (root.version !== 2) throw new Error("Unknown version.");
  const { stygian, theater, abyss } = root;
  if (stygian === undefined && theater === undefined && abyss === undefined)
    throw new Error("No battles.");
  const server = gameServer(root.server);

  const seasons = new Map<string, Season>();
  const unknown = new Set<string>();
  // One INSERT can't touch the same row twice, so repeats keep the best.
  const teams = new Map<string, BattleTeam>();
  const add = (season: Season, team: BattleTeam) => {
    seasons.set(`${season.mode}:${season.scheduleId}`, season);
    const { seconds, result, ...same } = team;
    const key = JSON.stringify(same);
    const before = teams.get(key);
    teams.set(key, {
      ...same,
      result: better(Math.max, before?.result ?? null, result),
      seconds: better(Math.min, before?.seconds ?? null, seconds),
    });
  };

  const readAt = savedTime(root.readAt, "readAt");
  for (const fights of stygianTeams(stygian ?? [])) {
    const { mode, scheduleId, difficulty } = fights[0]!;
    const closes = stygianSeasonCloses(scheduleId, server);
    if (closes) {
      const run = seasons.has("stygian:" + scheduleId)
        ? null
        : {
            difficulty,
            fights: fights
              .map(({ stage, team, travelerElement, seconds }) => ({
                stage,
                team,
                travelerElement,
                seconds,
              }))
              .sort((a, b) => a.stage - b.stage),
          };
      for (const team of fights)
        add(
          {
            mode,
            scheduleId,
            closes,
            record: { kind: "stygian-v1", readAt, run },
          },
          team,
        );
    } else unknown.add(scheduleId);
  }
  const wins = {
    theater: theaterWins(theater ?? [], theaterSeasons),
    abyss: abyssWins(abyss ?? [], server),
  };
  for (const { season, teams } of [...wins.theater, ...wins.abyss])
    if (season) for (const team of teams) add(season, team);

  return {
    server,
    readAt,
    owned:
      root.ownedCharacterIds === undefined
        ? null
        : ownedIds(root.ownedCharacterIds),
    teams: [...teams.values()],
    seasons: [...seasons.values()],
    unknownSeasons: [...unknown],
    wins: {
      theater: wins.theater.map(({ win }) => win),
      abyss: wins.abyss.map(({ win }) => win),
    },
  };
}

/**
 * Where the wins to send again are in the upload: the game sends a win once,
 * so the companion keeps these until the site knows the season or character.
 */
export function winsNotSaved(
  { wins }: Pick<BattleTeamsUpload, "wins">,
  unknownCharacters: number[],
): Record<"theater" | "abyss", number[]> {
  const waiting = (list: Win[]) =>
    list.flatMap(({ known, characters }, index) =>
      known && !characters.some((id) => unknownCharacters.includes(id))
        ? []
        : [index],
    );
  return { theater: waiting(wins.theater), abyss: waiting(wins.abyss) };
}
