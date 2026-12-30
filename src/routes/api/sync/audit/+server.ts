/** Companion Build Audit (docs/sync-audit.md). */
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { ignoredDoc } from "#lib/server/account-doc-tables.js";
import { requireAppKeyUser } from "#lib/server/app-key-auth.js";
import { requireFormatVersion } from "#lib/server/format-version.js";
import { goalEditSources } from "#lib/server/goal-edit-sources.js";
import { enforceApiRateLimit } from "#lib/server/rate-limit.js";
import { saveAuditIgnored, syncAudit } from "#lib/server/sync-audit.js";
import { requireAuditEdit } from "#lib/server/validation/audit-ignored.js";
import {
  assertNoDbError,
  requireJsonObject,
} from "#lib/server/validation/core.js";

export const GET: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const { data, error: err } = await syncAudit(goalEditSources, userId);
  assertNoDbError("GET /api/sync/audit", err);
  return Response.json(data);
};

export const POST: RequestHandler = async ({
  request,
  url,
  getClientAddress,
  setHeaders,
}) => {
  setHeaders({ "Cache-Control": "private, no-store" });
  await enforceApiRateLimit({ request, getClientAddress });
  requireFormatVersion(url, 1);
  const userId = await requireAppKeyUser(request);
  const edit = requireAuditEdit(await requireJsonObject(request));
  const result = await saveAuditIgnored(ignoredDoc, userId, edit);
  assertNoDbError("POST /api/sync/audit", result.error);
  if (result.full) throw error(409, "The ignored list is full.");
  return Response.json({ ok: true });
};
