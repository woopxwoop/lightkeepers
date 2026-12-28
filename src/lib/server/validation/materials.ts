/** Validators for owned material amounts (ADR-0044). */
import { error } from "@sveltejs/kit";
import {
  isOwnedMaterials,
  type OwnedMaterials,
  type SavedMaterials,
} from "#lib/planner/saved-materials.js";
import { requireExactKeys } from "#lib/server/validation/core.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

const MESSAGE = "Invalid materials payload";

/** Material ID to amount, as `ownedFromGood` makes it. */
export function requireOwnedMaterials(value: unknown): OwnedMaterials {
  if (!isOwnedMaterials(value)) throw error(400, MESSAGE);
  return value;
}

/**
 * Amounts from the companion app. Materials the planner doesn't know are
 * dropped. Everyone has something, so all zeros means the app misread the bag.
 */
export function requireSyncedMaterials(
  value: unknown,
  { materials }: Pick<UpgradeCostsCatalog, "materials">,
): OwnedMaterials {
  const known = Object.entries(requireOwnedMaterials(value)).filter(([id]) =>
    Object.hasOwn(materials, id),
  );
  if (!known.some(([, amount]) => amount > 0))
    throw error(400, "No known materials.");
  return Object.fromEntries(known);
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
