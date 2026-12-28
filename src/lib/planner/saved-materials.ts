/** Owned material amounts as they are stored and sent (ADR-0044). */

/** The largest count a GOOD producer writes (Mora stops here). */
export const MAX_AMOUNT = 0xffffffff;

/** Material ID to amount. Missing means unknown, 0 means none. */
export type OwnedMaterials = Record<string, number>;

/** Amounts as they are stored, and when they were saved. */
export type SavedMaterials = {
  materials: OwnedMaterials;
  /** ISO time. */
  updatedAt: string;
};

/** What an account or a guest has now. */
export type MaterialsState = {
  saved: SavedMaterials | null;
  /** The date of the amounts that were removed, while nothing newer is saved. */
  removedAt: string | null;
};

/** Several times the planner's catalog. */
const MAX_MATERIALS = 4096;

/** Whether `value` is amounts someone could have saved. Empty isn't. */
export function isOwnedMaterials(value: unknown): value is OwnedMaterials {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.length <= MAX_MATERIALS &&
    entries.every(
      ([id, amount]) =>
        /^[1-9]\d{0,8}$/.test(id) &&
        Number.isInteger(amount) &&
        amount >= 0 &&
        amount <= MAX_AMOUNT,
    )
  );
}

/** Amounts from storage or a server reply, or null when there are none. */
export function parseSavedMaterials(value: unknown): SavedMaterials | null {
  if (!value || typeof value !== "object") return null;
  const { materials, updatedAt } = value as Partial<SavedMaterials>;
  return isOwnedMaterials(materials) &&
    typeof updatedAt === "string" &&
    Number.isFinite(Date.parse(updatedAt))
    ? { materials, updatedAt }
    : null;
}
