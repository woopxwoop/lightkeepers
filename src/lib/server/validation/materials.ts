/** Validators for owned material amounts (ADR-0044). */
import { error } from "@sveltejs/kit";
import {
  isOwnedMaterials,
  type OwnedMaterials,
  type SavedMaterials,
} from "#lib/planner/saved-materials.js";
import { requireExactKeys } from "#lib/server/validation/core.js";

const MESSAGE = "Invalid materials payload";

/** Material ID to amount, as `ownedFromGood` makes it. */
export function requireOwnedMaterials(value: unknown): OwnedMaterials {
  if (!isOwnedMaterials(value)) throw error(400, MESSAGE);
  return value;
}

/** The body of an Undo: the amounts and date a removal took away. */
export function requireMaterialsRestore(
  value: unknown,
): SavedMaterials & { account: unknown } {
  const { account, materials, updatedAt } = requireExactKeys(
    value,
    ["account", "materials", "updatedAt"],
    MESSAGE,
  );
  if (typeof updatedAt !== "string" || updatedAt.length > 64)
    throw error(400, MESSAGE);
  const at = new Date(updatedAt);
  if (!Number.isFinite(at.getTime())) throw error(400, MESSAGE);
  return {
    account,
    materials: requireOwnedMaterials(materials),
    updatedAt: at.toISOString(),
  };
}
