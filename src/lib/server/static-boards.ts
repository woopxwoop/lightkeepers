/**
 * Everything the boards need that is the same for every player: versions, all
 * teams, enemies, schedules and the Abyss forecast. One cache for its readers,
 * `/api/static` and `/api/sync/endgame`.
 *
 * Cold builds can take several seconds (empty-roster team RPCs), so:
 *   - L1 LRU 15m with stale-while-revalidate (serve expired, refresh behind)
 *   - Valkey L2 when VALKEY_URL is set (shared across pm2 workers)
 */

import {
  loadClearedBosses,
  loadLiveStygian,
} from "#lib/server/live-stygian.js";
import type { LiveStygian } from "#lib/boards/live-stygian.js";
import { error } from "@sveltejs/kit";
import { serverDb } from "#lib/server/supabaseServer.js";
import { LRUCache } from "#lib/server/cache.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import { loadAbyssForecast } from "#lib/server/abyss-forecast.js";
import type { Tables } from "#lib/types/database.types.js";
import type {
  AbyssTeam,
  StygianEnemies,
  AbyssChamberEnemy,
  AbyssEnemies,
  StygianSchedule,
  StygianTeam,
} from "#lib/definitions.js";
import type { AbyssForecast } from "#lib/types/abyss-forecast.js";

type Version = Tables<"abyss_versions">;
type StygianVersion = Tables<"stygian_versions">;
type Enemy = Tables<"enemies">;

export type StaticBoards = {
  latestAbyssVersion: Version;
  latestStygianVersion: StygianVersion;
  allTeamsAbyss: AbyssTeam[];
  allTeamsStygian: StygianTeam[];
  stygianEnemies: StygianEnemies;
  abyssEnemies: AbyssEnemies;
  stygianSchedule: StygianSchedule;
  liveStygian: LiveStygian | null;
  /** Measured bosses with a usable Fearless clear by anyone; null if unknown. */
  stygianClearedBosses: number[] | null;
  abyssForecast: AbyssForecast | null;
};

// Single-entry cache — we only ever need the most recent fetch.
// Valkey L2 when VALKEY_URL is set so pm2 workers share cold SSR hits.
const staticCache = new LRUCache<StaticBoards>(1, 15 * 60 * 1000, {
  redisNamespace: "static:v2",
  staleWhileRevalidate: true,
});
const CACHE_KEY = "static";

async function fetchStaticBoards(): Promise<StaticBoards> {
  const [abyssVerRes, stygianVerRes] = await Promise.all([
    serverDb
      .from("abyss_versions")
      .select("*")
      .order("version_number", { ascending: false })
      .limit(1),
    serverDb
      .from("stygian_versions")
      .select("*")
      .order("version_number", { ascending: false })
      .limit(1),
  ]);

  // Transient query failures must not become version_number: -1 — that yields
  // empty team payloads which getOrSet would cache in L1/L2.
  assertNoDbError("static abyss_versions", abyssVerRes.error);
  assertNoDbError("static stygian_versions", stygianVerRes.error);

  const latestAbyssVersion = abyssVerRes.data?.[0];
  const latestStygianVersion = stygianVerRes.data?.[0];
  // Empty tables must not become version_number: -1 — that yields empty team
  // payloads which getOrSet would cache in L1/L2 for 15m.
  if (!latestAbyssVersion) {
    throw error(500, "Failed to fetch Abyss version");
  }
  if (!latestStygianVersion) {
    throw error(500, "Failed to fetch Stygian version");
  }

  // Fetch all teams + version enemies in parallel
  const [
    abyssTeamsRes,
    stygianTeamsRes,
    versionEnemiesRes,
    abyssScheduleRes,
    stygianScheduleRes,
    abyssForecast,
  ] = await Promise.all([
    serverDb.rpc("get_teams_with_characters_subset", {
      p_name_ids: [],
      p_version_number: latestAbyssVersion.version_number,
    }),
    serverDb.rpc("get_teams_with_characters_subset_stygian", {
      p_name_ids: [],
      p_version_number: latestStygianVersion.version_number,
    }),
    serverDb
      .from("stygian_version_enemies")
      .select("slot_index, enemy_id")
      .eq("version_number", latestStygianVersion.version_number),
    serverDb
      .from("lunaris_abyss_versions")
      .select("floors, buff_name, open_time")
      .eq("ys_abyss_version", latestAbyssVersion.version_number)
      .maybeSingle(),
    serverDb
      .from("lunaris_stygian_versions")
      .select("schedule_id, open_time, close_time, challenge_name")
      .eq("ys_stygian_version", latestStygianVersion.version_number)
      .maybeSingle(),
    loadAbyssForecast(latestAbyssVersion.version_number),
  ]);

  assertNoDbError("static abyss teams RPC", abyssTeamsRes.error);
  assertNoDbError("static stygian teams RPC", stygianTeamsRes.error);
  assertNoDbError("static stygian_version_enemies", versionEnemiesRes.error);
  assertNoDbError("static lunaris_abyss_versions", abyssScheduleRes.error);
  assertNoDbError("static lunaris_stygian_versions", stygianScheduleRes.error);

  const versionEnemyRows = versionEnemiesRes.data;
  const enemyIds = versionEnemyRows
    .map((r) => r.enemy_id)
    .filter((id): id is number => id !== null);

  const enemiesRes =
    enemyIds.length > 0
      ? await serverDb.from("enemies").select("*").in("id", enemyIds)
      : { data: [], error: null };

  assertNoDbError("static enemies", enemiesRes.error);

  const enemyMap = new Map(enemiesRes.data.map((e: Enemy) => [e.id, e]));

  // slot_index: 0=top, 1=middle, 2=bottom
  const slotRow = (idx: number) =>
    versionEnemyRows.find((r) => r.slot_index === idx);

  const stygianEnemies: StygianEnemies = {
    top: enemyMap.get(slotRow(0)?.enemy_id ?? -1) ?? null,
    middle: enemyMap.get(slotRow(1)?.enemy_id ?? -1) ?? null,
    bottom: enemyMap.get(slotRow(2)?.enemy_id ?? -1) ?? null,
  };

  // ── Parse abyss floors (floor 12) ───────────────────────────────────────
  // floors JSONB follows AbyssFloorRecord[] from hybrid sync
  // (scripts/sync/abyss-schedules.ts → #lib/types/schedules)
  type ParsedMonster = { id: number; name: string; icon: string };
  type FloorRecord = {
    floorId: number;
    floorIndex: number;
    chambers: {
      monsterLevel: number;
      firstHalfMonsters: ParsedMonster[];
      secondHalfMonsters: ParsedMonster[];
    }[];
  };

  const scheduleRow = abyssScheduleRes.data as {
    buff_name?: string | null;
    open_time?: string | null;
  } | null;
  const buffName: string | null = scheduleRow?.buff_name ?? null;
  const openTime: string | null = scheduleRow?.open_time ?? null;

  const emptyAbyssEnemies: AbyssEnemies = {
    top: [],
    bottom: [],
    buffName,
    openTime,
  };
  let abyssEnemies: AbyssEnemies = emptyAbyssEnemies;

  if (abyssScheduleRes.data?.floors) {
    try {
      const floors = abyssScheduleRes.data.floors as unknown as FloorRecord[];
      const floor12 = floors.find((f) => f.floorIndex === 12);

      if (floor12) {
        // Collect enemy IDs not yet in the Stygian enemy map
        const abyssEnemyIds = new Set<number>();
        for (const chamber of floor12.chambers) {
          for (const mon of [
            ...chamber.firstHalfMonsters,
            ...chamber.secondHalfMonsters,
          ]) {
            abyssEnemyIds.add(mon.id);
          }
        }

        const missingIds = [...abyssEnemyIds].filter((id) => !enemyMap.has(id));
        if (missingIds.length > 0) {
          const abyssEnemiesRes = await serverDb
            .from("enemies")
            .select("*")
            .in("id", missingIds);
          if (abyssEnemiesRes.error) {
            console.error(
              "fetchStaticBoards: abyss enemies query error",
              abyssEnemiesRes.error,
            );
          } else {
            for (const e of abyssEnemiesRes.data) {
              enemyMap.set(e.id, e as Enemy);
            }
          }
        }

        const toEnemy = (mon: ParsedMonster): AbyssChamberEnemy => {
          const enemy = enemyMap.get(mon.id);
          return {
            id: mon.id,
            name: mon.name,
            asset: enemy?.asset ?? mon.icon ?? null,
          };
        };

        abyssEnemies = {
          top: floor12.chambers.map((chamber, i) => ({
            chamber: i + 1,
            monsterLevel: chamber.monsterLevel,
            enemies: chamber.firstHalfMonsters.map(toEnemy),
          })),
          bottom: floor12.chambers.map((chamber, i) => ({
            chamber: i + 1,
            monsterLevel: chamber.monsterLevel,
            enemies: chamber.secondHalfMonsters.map(toEnemy),
          })),
          buffName,
          openTime,
        };
      }
    } catch (err) {
      console.error("fetchStaticBoards: malformed abyss floors JSONB", err);
      abyssEnemies = emptyAbyssEnemies;
    }
  }

  // ── Build Stygian schedule object ──────────────────────────────────────
  const stygianScheduleRow = stygianScheduleRes.data as {
    schedule_id?: number;
    open_time?: string | null;
    close_time?: string | null;
    challenge_name?: string | null;
  } | null;

  const stygianSchedule: StygianSchedule = stygianScheduleRow
    ? {
        scheduleId: stygianScheduleRow.schedule_id ?? 0,
        openTime: stygianScheduleRow.open_time ?? null,
        closeTime: stygianScheduleRow.close_time ?? null,
        challengeName: stygianScheduleRow.challenge_name ?? null,
      }
    : null;

  const [liveStygian, stygianClearedBosses] = await Promise.all([
    loadLiveStygian(stygianSchedule, latestStygianVersion.version_number),
    loadClearedBosses(enemyIds),
  ]);

  return {
    latestAbyssVersion,
    latestStygianVersion,
    allTeamsAbyss: abyssTeamsRes.data,
    allTeamsStygian: stygianTeamsRes.data,
    stygianEnemies,
    abyssEnemies,
    stygianSchedule,
    liveStygian,
    stygianClearedBosses,
    abyssForecast,
  };
}

export async function loadStaticBoards(): Promise<StaticBoards> {
  const boards = await staticCache.getOrSet(CACHE_KEY, fetchStaticBoards);
  return boards.liveStygian &&
    Date.now() >= Date.parse(boards.liveStygian.closeTime)
    ? { ...boards, liveStygian: null }
    : boards;
}
