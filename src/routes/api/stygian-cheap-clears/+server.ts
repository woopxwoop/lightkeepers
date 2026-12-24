/**
 * POST /api/stygian-cheap-clears
 *
 * Owned Stygian teams × Fearless (or Dire) clears with a cost/time Pareto
 * frontier under p_max_cost (+0.5 slack). Clients pick the best point for
 * the active ceiling (user cap or C0R0 floor).
 *
 * Body: {
 *   characters: string[];
 *   stygianVersion: number; // or scheduleId for the live cycle
 *   enemyIds: number[];
 *   difficulty?: "Fearless" | "Dire";
 *   maxCost?: number; // inclusive scrape-cost filter for aggregation (default 0)
 * }
 */

import type { RequestHandler } from "./$types";
import { serverDb } from "#lib/server/supabaseServer.js";
import { cachedRosterRpc } from "#lib/server/cached-rpc.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import {
  requireCharacterNameIds,
  requireJsonObject,
  requireNumberInRange,
} from "#lib/server/validation/core.js";
import {
  requireEnemyIds,
  requireStygianClearDifficulty,
} from "#lib/server/validation/stygian.js";
import { requireStygianClearSource } from "#lib/server/version-validation.js";
import type {
  StygianCheapClearRow,
  StygianCheapClearsPayload,
} from "#lib/definitions.js";
import { STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST } from "#lib/definitions.js";

const MAX_COST_CAP = 10_000;

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  if (isPlaywrightE2e()) {
    const payload: StygianCheapClearsPayload = { rows: [] };
    return Response.json(payload, {
      headers: { "Cache-Control": "no-store", "X-Playwright-E2E": "1" },
    });
  }

  await enforceApiRateLimit({ request, getClientAddress });

  const body = await requireJsonObject(request);
  const characters = requireCharacterNameIds(body.characters);
  const enemyIds = requireEnemyIds(body.enemyIds);
  const difficulty = requireStygianClearDifficulty(body.difficulty);
  const maxCost =
    body.maxCost === undefined || body.maxCost === null
      ? STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST
      : requireNumberInRange(
          body.maxCost,
          0,
          MAX_COST_CAP,
          `maxCost must be between 0 and ${MAX_COST_CAP}.`,
        );

  const { live, id } = await requireStygianClearSource(body, enemyIds);
  const args = {
    p_name_ids: characters,
    p_enemy_ids: enemyIds,
    p_difficulty: difficulty,
    p_max_cost: maxCost,
  };
  // Remove this local signature after the owner regenerates database types.
  type LiveRpc = (
    name: "get_live_stygian_clears_for_roster",
    params: typeof args,
  ) => PromiseLike<{
    data: StygianCheapClearRow[] | null;
    error: { message: string } | null;
  }>;

  const enemyKey = [...enemyIds].sort((a, b) => a - b).join(",");
  const rows = await cachedRosterRpc<StygianCheapClearRow>({
    cacheName: `stygian_cheap_clears:${live ? "schedule:" : ""}${difficulty}:c${maxCost}:${enemyKey}`,
    versionNumber: id,
    characters,
    run: () =>
      live
        ? (serverDb.rpc as unknown as LiveRpc)(
            "get_live_stygian_clears_for_roster",
            args,
          )
        : serverDb.rpc("get_stygian_cheap_clears_for_roster", {
            ...args,
            p_version_number: id,
          }),
  });

  const payload: StygianCheapClearsPayload = { rows };
  return Response.json(payload, {
    headers: { "Cache-Control": "private, max-age=60" },
  });
};
