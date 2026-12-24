/**
 * GET /api/stygian-enemy-teams?enemyId=…
 *
 * Historical top teams per Stygian cycle for one boss, ranked by the
 * slot-specific field_*_rate. Public meta — cache like character-analytics.
 */

import type { RequestHandler } from "./$types";
import { getStygianEnemyTeams } from "#lib/server/stygian-enemy-teams.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { requireEnemyId } from "#lib/server/validation/stygian.js";
import { e2eStygianEnemyTeamsPayload } from "#lib/e2e/fixtures.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  const enemyId = requireEnemyId(url.searchParams.get("enemyId"));

  if (isPlaywrightE2e()) {
    return Response.json(e2eStygianEnemyTeamsPayload(enemyId), {
      headers: {
        "Cache-Control": "no-store",
        "X-Playwright-E2E": "1",
      },
    });
  }

  await enforceApiRateLimit({ request, getClientAddress });

  const payload = await getStygianEnemyTeams(enemyId);

  return Response.json(payload, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
    },
  });
};
