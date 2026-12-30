/** Validator for `/api/audit-ignored`: the ids and the revision they replace. */
import { error } from "@sveltejs/kit";
import {
  requireCharacterNameId,
  requireCharacterNameIds,
  requireExactKeys,
} from "#lib/server/validation/core.js";

import { requireBaseRev } from "#lib/server/validation/roster.js";
import { parseIgnored } from "#lib/sync/ignored-doc.js";

/** The app changes one flag, never the whole list. */
export function requireAuditEdit(body: Record<string, unknown>) {
  const message = "Invalid audit change";
  const { id, ignored } = requireExactKeys(body, ["id", "ignored"], message);
  if (typeof ignored !== "boolean") throw error(400, message);
  return { id: requireCharacterNameId(id), ignored };
}

/** Every client sends `baseRev`; without it a save could undo another device. */
export function requireIgnoredWrite(body: Record<string, unknown>): {
  ignored: string[];
  baseRev: string | null;
} {
  const ignored = parseIgnored(requireCharacterNameIds(body.ignored));
  const baseRev = requireBaseRev(body.baseRev);
  if (baseRev === undefined) throw error(400, "baseRev is required.");
  return { ignored, baseRev };
}
