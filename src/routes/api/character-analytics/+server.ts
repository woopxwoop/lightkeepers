/**
 * GET /api/character-analytics?nameId=…&mode=abyss|stygian
 *
 * Per-character usage series + top teams by version. Public meta (not
 * roster-keyed) — cache like /api/tierlist.
 */

import type { RequestHandler } from "./$types";
import { getCharacterAnalytics } from "#lib/server/character-analytics.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { requireCharacterNameId } from "#lib/server/validation/core.js";
import { requireAnalyticsMode } from "#lib/server/validation/stygian.js";
import { e2eCharacterAnalyticsPayload } from "#lib/e2e/fixtures.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
}) => {
  if (isPlaywrightE2e()) {
    const nameId = requireCharacterNameId(url.searchParams.get("nameId"));
    const mode = requireAnalyticsMode(url.searchParams.get("mode"));
    return Response.json(e2eCharacterAnalyticsPayload(nameId, mode), {
      headers: {
        "Cache-Control": "no-store",
        "X-Playwright-E2E": "1",
      },
    });
  }

  await enforceApiRateLimit({ request, getClientAddress });

  const nameId = requireCharacterNameId(url.searchParams.get("nameId"));
  const mode = requireAnalyticsMode(url.searchParams.get("mode"));

  const payload = await getCharacterAnalytics(nameId, mode);

  return Response.json(payload, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
    },
  });
};
