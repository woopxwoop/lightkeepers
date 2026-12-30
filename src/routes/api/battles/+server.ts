import { dev } from "$app/env";
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "#lib/server/validation/core.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { getPool } from "#lib/server/pool.js";
import { loadBattles } from "#lib/server/battles.js";

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  if (!dev) error(404, "Not found");
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const battles = await loadBattles(getPool(), user.id);
  return Response.json(
    { account: user.id, ...battles },
    { headers: { "Cache-Control": "private, no-store" } },
  );
};
