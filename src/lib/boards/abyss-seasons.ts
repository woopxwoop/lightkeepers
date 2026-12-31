/**
 * Spiral Abyss seasons, from the game's `TowerScheduleExcelConfigData`. Add new
 * ones with each game version: chambers won in a season missing here aren't
 * saved, and the companion sends them again later.
 */
import type { GameServer } from "#lib/boards/battle-chronicle.js";
import { serverTime } from "#lib/boards/server-time.js";

/** Each floor's id, with the `TowerLevel` id of its first chamber. */
type Floors = Record<string, number>;

type Season = {
  scheduleId: string;
  /** Seasons change at 04:00 server time. */
  opens: string;
  closes: string;
  /** The season's Blessing, for its picture. */
  blessing: string;
  /** Floors 11 and 12, whose ids belong to one season. */
  floor12: number;
  own: Floors;
  /** Floors 9 and 10, whose ids are used for many seasons. */
  shared: Floors;
};

const SINCE_122 = { "1134": 400, "1135": 403 };

const SEASONS: Season[] = [
  {
    scheduleId: "126",
    opens: "2026-12-16",
    closes: "2027-01-16",
    blessing: "UI_TowerBlessing_106",
    floor12: 1145,
    own: { "1144": 430, "1145": 433 },
    shared: SINCE_122,
  },
  {
    scheduleId: "127",
    opens: "2027-01-16",
    closes: "2027-02-16",
    blessing: "UI_TowerBlessing_103",
    floor12: 1147,
    own: { "1146": 436, "1147": 439 },
    shared: SINCE_122,
  },
];

const at = (day: string, server: GameServer) =>
  serverTime(`${day}T04:00:00`, server);

/**
 * The season a chamber was won in and its `TowerLevel` id, or undefined when
 * the site doesn't know them. The time only matters on floors 9 and 10.
 */
export function abyssChamber(win: {
  floorId: number;
  /** 1 to 3. */
  chamber: number;
  /** ISO time. */
  wonAt: string;
  server: GameServer;
}): { scheduleId: string; closes: string; stage: number } | undefined {
  const { floorId, chamber, wonAt, server } = win;
  for (const { scheduleId, opens, closes, own, shared } of SEASONS) {
    const open = wonAt >= at(opens, server) && wonAt < at(closes, server);
    const first = own[floorId] ?? (open ? shared[floorId] : undefined);
    if (first === undefined) continue;
    const stage = first + chamber - 1;
    return { scheduleId, closes: at(closes, server), stage };
  }
}

export function floor12Stages(scheduleId: string) {
  const season = SEASONS.find((s) => s.scheduleId === scheduleId);
  if (!season) return [];
  const first = season.own[season.floor12]!;
  return [first, first + 1, first + 2];
}

export const abyssSeasonIds = SEASONS.map((s) => s.scheduleId);

/** Its ISO times on that server and its picture. Undefined when not known. */
export function abyssSeason(scheduleId: string, server: GameServer) {
  const season = SEASONS.find((s) => s.scheduleId === scheduleId);
  return (
    season && {
      opens: at(season.opens, server),
      closes: at(season.closes, server),
      blessing: season.blessing,
    }
  );
}

/** Its floors, 12 first, with their three chambers' `TowerLevel` ids. */
export function abyssFloors(
  scheduleId: string,
): { floor: number; stages: number[] }[] {
  const season = SEASONS.find((s) => s.scheduleId === scheduleId);
  if (!season) return [];
  const firsts = (floors: Floors) =>
    Object.entries(floors)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, first]) => first);
  return [...firsts(season.shared), ...firsts(season.own)]
    .map((first, i) => ({
      floor: 9 + i,
      stages: [first, first + 1, first + 2],
    }))
    .reverse();
}
