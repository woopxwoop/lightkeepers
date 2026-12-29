/**
 * GET/POST/DELETE /api/roster
 *
 * Auth-gated roster sync for logged-in users. Every handler is rate limited,
 * requires a session, and scopes reads/writes to that user's row.
 * GET → { roster, rev, account }. Optional POST `weapons` / `artifacts` write the
 * inventory slices without clearing them on roster-only saves. `materials`
 * (ADR-0044) are saved after the roster, and only if the roster was. `attachId`
 * names the import they came with: sent again, it replaces nothing newer.
 * POST { roster, baseRev?, account? } → 200 { ok, rev } or 409 { roster, rev } when
 * `baseRev` is stale (`#lib/server/account-doc.js`).
 */

import type { RequestHandler } from "./$types";
import { getPool } from "#lib/server/pool.js";
import { saveMaterials } from "#lib/server/user-materials.js";
import { requireOwnedMaterials } from "#lib/server/validation/materials.js";
import { serverDb } from "#lib/server/supabaseServer.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import {
  accountDocWriteResponse,
  rosterDoc,
} from "#lib/server/account-doc-tables.js";
import {
  assertNoDbError,
  requireJsonObject,
  requireUser,
} from "#lib/server/validation/core.js";
import {
  requireAttachId,
  requireBaseRev,
  requireExpectedAccount,
  requireInventoryArtifacts,
  requireInventoryWeapons,
  requireMatchingAccount,
  requireRosterEntries,
} from "#lib/server/validation/roster.js";
import { writeUserRoster } from "#lib/server/user-rosters.js";

export const GET: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);

  const { data, rev, error: err } = await rosterDoc.read(user.id, "roster");
  assertNoDbError("GET /api/roster", err);

  return Response.json({ roster: data, rev, account: user.id });
};

export const POST: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);

  const body = await requireJsonObject(request);
  const roster = requireRosterEntries(body.roster);
  const weapons =
    body.weapons === undefined
      ? undefined
      : requireInventoryWeapons(body.weapons);
  const artifacts =
    body.artifacts === undefined
      ? undefined
      : requireInventoryArtifacts(body.artifacts);
  const materials =
    body.materials === undefined
      ? undefined
      : requireOwnedMaterials(body.materials);

  const baseRev = requireBaseRev(body.baseRev);
  const attachId = requireAttachId(body.attachId);
  requireExpectedAccount(body.account, user.id);

  const result = await writeUserRoster(
    {
      user_id: user.id,
      roster,
      ...(weapons !== undefined ? { weapons } : {}),
      ...(artifacts !== undefined ? { artifacts } : {}),
      ...(attachId !== undefined ? { attachId } : {}),
    },
    baseRev,
    body.travelerElements === true,
  );
  // The roster is saved by now, so a failure here can't refuse the request.
  const materialsOmitted =
    materials !== undefined &&
    result.status === "written" &&
    !(await saveMaterials(
      getPool(),
      user.id,
      materials,
      // One date however often it is sent, so amounts saved or removed since stay.
      result.savedAt ?? result.rev,
    ).then(
      () => true,
      () => false,
    ));
  const currentClient = body.travelerElements === true;
  const hasInventory = weapons !== undefined || artifacts !== undefined;
  return accountDocWriteResponse({
    label: "POST /api/roster",
    doc: rosterDoc,
    userId: user.id,
    column: "roster",
    result,
    // An older tab only clears its pending inventory after a successful
    // response. A synthetic conflict would make it send the same import again.
    storedDiffers:
      !currentClient &&
      !hasInventory &&
      baseRev !== undefined &&
      !!result.storedRoster,
    extra: {
      ...(result.inventoryOmitted ? { inventoryOmitted: true } : {}),
      ...(materialsOmitted ? { materialsOmitted: true } : {}),
      ...(result.weaponsReplaced ? { weaponsReplaced: true } : {}),
      ...(currentClient && result.storedRoster
        ? { roster: result.storedRoster }
        : {}),
    },
  });
};

export const DELETE: RequestHandler = async ({
  locals,
  request,
  getClientAddress,
}) => {
  await enforceApiRateLimit({ request, getClientAddress });
  const user = requireUser(locals);
  const body = await requireJsonObject(request);
  requireMatchingAccount(body.account, user.id);

  const { error: err } = await serverDb
    .from("user_rosters")
    .delete()
    .eq("user_id", user.id);
  assertNoDbError("DELETE /api/roster", err);

  return Response.json({ ok: true });
};
