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

function requireDate(value: unknown): string {
  const at = typeof value === "string" && value.length <= 64 ? value : "";
  if (!Number.isFinite(Date.parse(at))) throw error(400, MESSAGE);
  return new Date(at).toISOString();
}

/** The body of a removal: the date of the amounts the player saw. */
export function requireMaterialsRemoval(value: unknown): {
  account: unknown;
  updatedAt: string;
} {
  const body = requireExactKeys(value, ["account", "updatedAt"], MESSAGE);
  return { account: body.account, updatedAt: requireDate(body.updatedAt) };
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
  return {
    account,
    materials: requireOwnedMaterials(materials),
    updatedAt: requireDate(updatedAt),
  };
}
