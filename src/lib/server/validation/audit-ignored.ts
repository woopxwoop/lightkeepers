/** Validator for `/api/audit-ignored`: the ids and the revision they replace. */
import { error } from "@sveltejs/kit";
import { requireCharacterNameIds } from "#lib/server/validation/core.js";
import { requireBaseRev } from "#lib/server/validation/roster.js";
import { parseIgnored } from "#lib/sync/ignored-doc.js";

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
