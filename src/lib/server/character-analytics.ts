/** One character's usage and top teams, cached. The same for every player. */
import { serverDb } from "#lib/server/supabaseServer.js";
import { LRUCache } from "#lib/server/cache.js";
import { assertNoDbError } from "#lib/server/validation/core.js";
import { TOP_TEAMS_LIMIT } from "#lib/boards/character-teams.js";
import type { CharacterAnalyticsPayload } from "#lib/definitions.js";

const analyticsCache = new LRUCache<CharacterAnalyticsPayload>(
  256,
  15 * 60 * 1000,
  {
    // Bump when the payload shape or its meaning changes: v2 added
    // bossClears, v3 added boss_clears and fixed Abyss teams, v4 fixed the
    // middle/bottom boss swap in boss clears.
    redisNamespace: "character-analytics-v4",
    staleWhileRevalidate: true,
  },
);

async function fetchCharacterAnalytics(
  nameId: string,
  mode: "abyss" | "stygian",
): Promise<CharacterAnalyticsPayload> {
  if (mode === "stygian") {
    const [usageRes, teamsRes, bossRes] = await Promise.all([
      serverDb.rpc("get_character_usage_series_stygian", {
        p_name_id: nameId,
      }),
      serverDb.rpc("get_character_top_teams_by_version_stygian", {
        p_name_id: nameId,
        p_limit: TOP_TEAMS_LIMIT,
      }),
      serverDb.rpc("get_character_boss_clears_stygian", {
        p_name_id: nameId,
      }),
    ]);
    assertNoDbError("character-analytics usage stygian", usageRes.error);
    assertNoDbError("character-analytics teams stygian", teamsRes.error);
    assertNoDbError("character-analytics bosses stygian", bossRes.error);
    return {
      nameId,
      mode: "stygian" as const,
      usage: usageRes.data ?? [],
      teams: teamsRes.data ?? [],
      bossClears: bossRes.data ?? [],
    };
  }

  const [usageRes, teamsRes] = await Promise.all([
    serverDb.rpc("get_character_usage_series_abyss", { p_name_id: nameId }),
    serverDb.rpc("get_character_top_teams_by_version_abyss", {
      p_name_id: nameId,
      p_limit: TOP_TEAMS_LIMIT,
    }),
  ]);
  assertNoDbError("character-analytics usage abyss", usageRes.error);
  assertNoDbError("character-analytics teams abyss", teamsRes.error);
  return {
    nameId,
    mode: "abyss" as const,
    usage: usageRes.data ?? [],
    teams: teamsRes.data ?? [],
  };
}

export function getCharacterAnalytics(
  nameId: string,
  mode: "abyss" | "stygian",
): Promise<CharacterAnalyticsPayload> {
  return analyticsCache.getOrSet(`${mode}:${nameId}`, () =>
    fetchCharacterAnalytics(nameId, mode),
  );
}
