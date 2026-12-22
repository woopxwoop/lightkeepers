/**
 * Server fetch for the newest Imaginarium Theater seasons.
 * Source: `genshin/data/theater-seasons.json` on the asset CDN, the pipeline's
 * `data/output/theater/latest.json`.
 */
import { LRUCache } from "#lib/server/cache.js";
import { CDN_FETCH_TIMEOUT_MS, fetchWithTimeout } from "#lib/cdn-fetch.js";
import type {
  TheaterAct,
  TheaterArcana,
  TheaterCharacter,
  TheaterDifficulty,
  TheaterEnemy,
  TheaterSeason,
  TheaterStage,
} from "#lib/types/theater.js";

const CDN_SEASONS =
  "https://api.lightkeepers.moe/genshin/data/theater-seasons.json";

const cache = new LRUCache<TheaterSeason[]>(1, 15 * 60 * 1000, {
  redisNamespace: "theater",
});

type Check = (value: unknown) => boolean;

const isString: Check = (value) => typeof value === "string";
const isNumber: Check = (value) => Number.isFinite(value);
const isBoolean: Check = (value) => typeof value === "boolean";
const isOptionalNumber: Check = (value) =>
  value === undefined || isNumber(value);
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const listOf =
  (check: Check, min = 0): Check =>
  (value) =>
    Array.isArray(value) && value.length >= min && value.every(check);
/** One check per field of `T`, so a new field can't go unchecked. */
const shape =
  <T>(fields: Record<keyof T, Check>): Check =>
  (value) =>
    typeof value === "object" &&
    value !== null &&
    Object.entries<Check>(fields).every(([key, check]) =>
      check((value as Record<string, unknown>)[key]),
    );

const isCharacter = shape<TheaterCharacter>({
  game_id: isNumber,
  name_id: isString,
  name: isString,
  element: orNull(isString),
});
const isStage = shape<TheaterStage>({
  id: isOptionalNumber,
  boss: orNull(isString),
  elite: isBoolean,
  enemies: listOf(shape<TheaterEnemy>({ name: isString, icon: isString })),
  hints: listOf(isString),
});
const isDifficulty = shape<TheaterDifficulty>({
  difficultyId: isOptionalNumber,
  difficulty: isNumber,
  minLevel: isNumber,
  minAlternates: isNumber,
  maxAlternates: isNumber,
  acts: listOf(
    shape<TheaterAct>({
      act: isNumber,
      enemyLevel: isNumber,
      stages: listOf(isStage, 1),
    }),
  ),
  arcana: listOf(
    shape<TheaterArcana>({
      enemyLevel: isNumber,
      stage: isStage,
      hazard: orNull(isString),
    }),
  ),
});
const isSeason = shape<TheaterSeason>({
  seasonId: isNumber,
  beginTime: isString,
  endTime: isString,
  elements: listOf(isString),
  openers: listOf(isCharacter),
  guests: listOf(isCharacter),
  difficulties: listOf(isDifficulty, 1),
});

export async function fetchTheaterSeasons(): Promise<TheaterSeason[]> {
  // `fetchWithTimeout` stops its own timer at the headers; this one also
  // bounds the body, so a stalled download can't hold the cache fill open.
  const res = await fetchWithTimeout(CDN_SEASONS, {
    signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`theater CDN HTTP ${res.status}`);
  const seasons: unknown = await res.json();
  // Throwing keeps a malformed file out of the shared cache.
  if (!listOf(isSeason)(seasons)) {
    throw new Error("theater CDN sent malformed seasons");
  }
  return seasons as TheaterSeason[];
}

export async function getTheaterSeasons(): Promise<TheaterSeason[]> {
  return cache.getOrSet("seasons", fetchTheaterSeasons);
}

/** None when the file can't be loaded, so other modes' teams still save. */
export async function theaterSeasonsOrNone(): Promise<TheaterSeason[]> {
  try {
    return await getTheaterSeasons();
  } catch (err) {
    console.error("theaterSeasonsOrNone:", err);
    return [];
  }
}
