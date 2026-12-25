/**
 * GET /api/tierlist
 *
 * Stygian cream-of-the-crop from `character_usage_avg_stygian`, split into
 * limited 5★ and non-limited (4★ + standard 5★) boards. Cutoff via relative
 * largest gap (ranks 8–16 limited / 24–32 non-limited). Also returns
 * `usageByNameId` for every catalog character with positive avg usage.
 * Independent of roster — cache hard like /api/static.
 */

import type { RequestHandler } from "./$types";
import { getTierList } from "#lib/server/tierlist.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { e2eTierListPayload } from "#lib/e2e/fixtures.js";

export const GET: RequestHandler = async () => {
  if (isPlaywrightE2e()) {
    return Response.json(e2eTierListPayload(), {
      headers: {
        "Cache-Control": "no-store",
        "X-Playwright-E2E": "1",
      },
    });
  }

  const payload = await getTierList();

  return Response.json(payload, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
    },
  });
};
