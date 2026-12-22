import { TRAVELER_GUIDE_ELEMENTS } from "#lib/utils.js";

export const battleChronicleModes = ["abyss", "theater", "stygian"] as const;
type Mode = (typeof battleChronicleModes)[number];

/** HoYoLAB's codes for America, Europe, Asia and TW/HK/MO. */
const gameServers = ["os_usa", "os_euro", "os_asia", "os_cht"] as const;

function gameServer(value: unknown) {
  const server = gameServers.find((code) => code === value);
  if (!server) throw new Error("Unknown game server.");
  return server;
}

/**
 * The game account a Chronicle request asked about, or undefined. `uid` only
 * tells accounts apart during a refresh; it must never be saved or logged.
 */
export function chronicleRequestAccount(requestUrl: string) {
  const query = new URL(requestUrl).searchParams;
  const server = gameServers.find((code) => code === query.get("server"));
  const uid = query.get("role_id");
  return server && uid ? { server, uid } : undefined;
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Expected an object at ${path}.`);
  }
  return value as Record<string, unknown>;
}

function rows(value: unknown, path: string) {
  if (!Array.isArray(value) || value.length > 100)
    throw new Error(`Expected a list at ${path}.`);
  return value.map((row, index) => object(row, `${path}[${index}]`));
}

function integer(value: unknown, path: string, min = 0) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min
  ) {
    throw new Error(`Expected an integer of at least ${min} at ${path}.`);
  }
  return value;
}

function flag(value: unknown, path: string) {
  if (typeof value !== "boolean")
    throw new Error(`Expected a boolean at ${path}.`);
  return value;
}

function scheduleId(value: unknown) {
  const id =
    typeof value === "string"
      ? value
      : String(integer(value, "schedule_id", 1));
  if (!/^[1-9]\d{0,14}$/.test(id)) {
    throw new Error(
      "Expected a season id of at most 15 digits at schedule_id.",
    );
  }
  return id;
}

/** Aether's id, which the site uses for both twins, and Lumine's. */
const TRAVELER_ID = 10000005;
const LUMINE_ID = 10000007;

function characterId(value: unknown, path: string) {
  const id = integer(value, path, 1);
  return id === LUMINE_ID ? TRAVELER_ID : id;
}

function team(value: unknown, list: string, id: "id" | "avatar_id") {
  return rows(value, list).map((avatar) =>
    characterId(avatar[id], `${list}.${id}`),
  );
}

/** `travelerElement` for a team with the Traveler and a known element. */
function travelerElement(team: number[], value: unknown) {
  const element = TRAVELER_GUIDE_ELEMENTS.find((name) => name === value);
  return element && team.includes(TRAVELER_ID)
    ? { travelerElement: element }
    : {};
}

/** A team from a response that gives each character's element. */
function teamWithElement(value: unknown, list: string) {
  const members = team(value, list, "avatar_id");
  const at = members.indexOf(TRAVELER_ID);
  return {
    team: members,
    ...travelerElement(members, rows(value, list)[at]?.element),
  };
}

function enemyName(value: unknown) {
  if (typeof value !== "string" || !value || value.length > 100)
    throw new Error("Invalid enemy name.");
  return value;
}

/** Enemy names, which identify the stage an act drew. */
function enemyNames(value: unknown) {
  if (!Array.isArray(value) || value.length > 30)
    throw new Error("Invalid enemy list.");
  return value.map(enemyName);
}

function decodeAbyss(data: Record<string, unknown>) {
  const season = {
    scheduleId: scheduleId(data.schedule_id),
    floors: rows(data.floors, "floors").map((floor) => ({
      floor: integer(floor.index, "floors.index", 1),
      chambers: rows(floor.levels, "levels").map((level) => ({
        chamber: integer(level.index, "levels.index", 1),
        stars: integer(level.star, "levels.star"),
        maxStars: integer(level.max_star, "levels.max_star"),
        halves: rows(level.battles, "battles").map((battle) => {
          const half = battle.index;
          if (half !== 1 && half !== 2)
            throw new Error("Invalid Abyss half index.");
          return { half, team: team(battle.avatars, "avatars", "id") };
        }),
      })),
    })),
  };
  return {
    mode: "abyss" as const,
    seasons: season.floors.length ? [season] : [],
  };
}

function decodeTheater(data: Record<string, unknown>) {
  return {
    mode: "theater" as const,
    seasons: rows(data.data, "data.data").flatMap((entry) => {
      if (!flag(entry.has_detail_data, "has_detail_data")) return [];
      const detail = object(entry.detail, "detail");
      const stats = object(detail.detail_stat, "detail_stat");
      return [
        {
          scheduleId: scheduleId(
            object(entry.schedule, "schedule").schedule_id,
          ),
          difficultyId: integer(stats.difficulty_id, "difficulty_id", 1),
          stellas: integer(stats.medal_num, "medal_num"),
          fights: rows(detail.rounds_data, "rounds_data").map((fight) => ({
            act: integer(fight.round_id, "round_id", 1),
            tarotBout: flag(fight.is_tarot, "is_tarot")
              ? integer(fight.tarot_serial_no, "tarot_serial_no", 1)
              : null,
            stella: flag(fight.is_get_medal, "is_get_medal"),
            enemies: enemyNames(
              rows(fight.enemies, "enemies").map((enemy) => enemy.name),
            ),
            ...teamWithElement(fight.avatars, "avatars"),
          })),
        },
      ];
    }),
  };
}

function decodeStygian(data: Record<string, unknown>) {
  return {
    mode: "stygian" as const,
    seasons: rows(data.data, "data.data").flatMap((entry) => {
      const solo = object(entry.single, "single");
      if (!flag(solo.has_data, "single.has_data")) return [];
      const bosses = rows(solo.challenge, "single.challenge")
        .map((fight) => ({
          monsterId: integer(
            object(fight.monster, "monster").monster_id,
            "monster_id",
            1,
          ),
          enemy: enemyName(object(fight.monster, "monster").name),
          ...teamWithElement(fight.teams, "teams"),
        }))
        .filter((boss) => boss.team.length > 0);
      if (!bosses.length) return [];
      return [
        {
          scheduleId: scheduleId(
            object(entry.schedule, "schedule").schedule_id,
          ),
          difficulty: integer(
            object(solo.best, "single.best").difficulty,
            "difficulty",
            1,
          ),
          bosses,
        },
      ];
    }),
  };
}

/** Decode a saved HoYoLAB Battle Chronicle JSON response body. */
export function decodeBattleChronicle(mode: Mode, response: unknown) {
  const envelope = object(response, "response");
  if (envelope.retcode !== 0)
    throw new Error("Battle Chronicle did not return a successful response.");
  const data = object(envelope.data, "data");
  switch (mode) {
    case "abyss":
      return decodeAbyss(data);
    case "theater":
      return decodeTheater(data);
    case "stygian":
      return decodeStygian(data);
  }
}

/** Identify detailed Chronicle responses among the other JSON loaded by its page. */
export function decodeObservedBattleChronicle(response: unknown) {
  try {
    const envelope = object(response, "response");
    if (envelope.retcode !== 0) return;
    const data = object(envelope.data, "data");
    if (Array.isArray(data.floors)) return decodeAbyss(data);

    const entries = rows(data.data, "data.data");
    if (
      entries.length &&
      entries.every((entry) => "single" in entry && "mp" in entry)
    ) {
      const decoded = decodeStygian(data);
      // The page first loads a summary: same shape, but every team is empty.
      const recorded = entries.some(
        (entry) => object(entry.single, "single").has_data === true,
      );
      return recorded && !decoded.seasons.length ? undefined : decoded;
    }
    if (
      ("tarot_card_state" in data || entries.length > 0) &&
      entries.every(
        (entry) => entry.has_data === false || entry.has_detail_data === true,
      ) &&
      ("tarot_card_state" in data ||
        entries.some((entry) => entry.has_detail_data === true))
    ) {
      return decodeTheater(data);
    }
  } catch {
    // The page also loads summaries and unrelated game data.
  }
}

export const maxBattleChronicleImportBytes = 1024 * 1024;

function expectMode(root: Record<string, unknown>, mode: Mode) {
  const section = object(root[mode], mode);
  if (section.mode !== mode) throw new Error(`Incorrect mode at ${mode}.`);
  return section;
}

function characterIds(value: unknown) {
  if (!Array.isArray(value) || value.length > 4)
    throw new Error("Invalid team.");
  return value.map((id) => characterId(id, "character id"));
}

function savedTeam(fight: Record<string, unknown>) {
  const members = characterIds(fight.team);
  return {
    team: members,
    ...travelerElement(members, fight.travelerElement),
  };
}

export type BattleChroniclePayload = ReturnType<
  typeof battleChronicleImportPayload
>;

/** Construct the exact allowed payload from a locally saved refresh file. */
export function battleChronicleImportPayload(value: unknown) {
  const root = object(value, "refresh");
  const abyss = expectMode(root, "abyss");
  const theater = expectMode(root, "theater");
  const stygian = expectMode(root, "stygian");

  return {
    server: gameServer(root.server),
    abyss: {
      mode: "abyss" as const,
      seasons: rows(abyss.seasons, "Abyss seasons").map((season) => ({
        scheduleId: scheduleId(season.scheduleId),
        floors: rows(season.floors, "floors").map((floor) => ({
          floor: integer(floor.floor, "floor", 1),
          chambers: rows(floor.chambers, "chambers").map((chamber) => ({
            chamber: integer(chamber.chamber, "chamber", 1),
            stars: integer(chamber.stars, "stars"),
            maxStars: integer(chamber.maxStars, "maxStars"),
            halves: rows(chamber.halves, "halves").map((entry) => {
              const half = entry.half;
              if (half !== 1 && half !== 2)
                throw new Error("Invalid Abyss half index.");
              return { half, team: characterIds(entry.team) };
            }),
          })),
        })),
      })),
    },
    theater: {
      mode: "theater" as const,
      seasons: rows(theater.seasons, "Theater seasons").map((season) => ({
        scheduleId: scheduleId(season.scheduleId),
        difficultyId: integer(season.difficultyId, "difficultyId", 1),
        stellas: integer(season.stellas, "stellas"),
        fights: rows(season.fights, "Theater fights").map((fight) => ({
          act: integer(fight.act, "act", 1),
          tarotBout:
            fight.tarotBout === null
              ? null
              : integer(fight.tarotBout, "tarotBout", 1),
          stella: flag(fight.stella, "stella"),
          enemies: enemyNames(fight.enemies),
          ...savedTeam(fight),
        })),
      })),
    },
    stygian: {
      mode: "stygian" as const,
      seasons: rows(stygian.seasons, "Stygian seasons").map((season) => ({
        scheduleId: scheduleId(season.scheduleId),
        difficulty: integer(season.difficulty, "difficulty", 1),
        bosses: rows(season.bosses, "Stygian bosses").map((boss) => {
          const saved = savedTeam(boss);
          if (!saved.team.length) throw new Error("Missing Stygian team.");
          return {
            monsterId: integer(boss.monsterId, "monsterId", 1),
            enemy: enemyName(boss.enemy),
            ...saved,
          };
        }),
      })),
    },
  };
}
