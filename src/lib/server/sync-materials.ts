/** What `GET /api/sync/materials` sends (docs/sync-materials.md). */
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

/** Every material a goal can cost, with Mora and the EXP items. */
export function syncMaterials({
  materials,
}: Pick<UpgradeCostsCatalog, "materials">) {
  return {
    materials: Object.entries(materials).map(([id, { name }]) => ({
      id,
      name,
    })),
  };
}
