/**
 * GET /api/static
 *
 * Long-lived meta payload used by Abyss / Stygian / bootstrap warm-up:
 *   - latestAbyssVersion / latestStygianVersion
 *   - allTeamsAbyss / allTeamsStygian
 *   - abyssEnemies / stygianEnemies / stygianSchedule
 *   - liveStygian: open game schedule ahead of measured usage, else null
 *   - stygianClearedBosses: measured bosses anyone has cleared, null if unknown
 *   - abyssForecast: predicted teams while a new Abyss has no data, else null
 *
 * Built and cached in `server/static-boards.ts`; Cloudflare caches on top
 * (s-maxage=300, stale-while-revalidate=60).
 */

import type { RequestHandler } from "./$types";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { loadStaticBoards } from "#lib/server/static-boards.js";
import { e2eStaticPayload } from "#lib/e2e/fixtures.js";

export const GET: RequestHandler = async () => {
  if (isPlaywrightE2e()) {
    return Response.json(e2eStaticPayload(), {
      headers: {
        "Cache-Control": "no-store",
        "X-Playwright-E2E": "1",
      },
    });
  }

  const payload = await loadStaticBoards();

  return Response.json(payload, {
    headers: {
      // Cloudflare will cache this response for 5 minutes,
      // serving stale for an extra 60s while it revalidates.
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
    },
  });
};
