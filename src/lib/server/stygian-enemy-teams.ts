/** Top teams against one Stygian enemy, cached. The same for every player. */
import { serverDb } from "#lib/server/supabaseServer.js";
import { LRUCache } from "#lib/server/cache.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import { TOP_TEAMS_LIMIT } from "#lib/boards/character-teams.js";
import type { StygianEnemyTeamsPayload } from "#lib/definitions.js";

const enemyTeamsCache = new LRUCache<StygianEnemyTeamsPayload>(
  256,
  15 * 60 * 1000,
  {
    redisNamespace: "stygian-enemy-teams",
    staleWhileRevalidate: true,
  },
);

async function fetchEnemyTeams(
  enemyId: number,
): Promise<StygianEnemyTeamsPayload> {
  const teamsRes = await serverDb.rpc("get_top_teams_for_stygian_enemy", {
    p_enemy_id: enemyId,
    p_limit: TOP_TEAMS_LIMIT,
  });
  assertNoDbError("stygian-enemy-teams", teamsRes.error);
  return {
    enemyId,
    teams: teamsRes.data ?? [],
  };
}

export function getStygianEnemyTeams(
  enemyId: number,
): Promise<StygianEnemyTeamsPayload> {
  return enemyTeamsCache.getOrSet(String(enemyId), () =>
    fetchEnemyTeams(enemyId),
  );
}
