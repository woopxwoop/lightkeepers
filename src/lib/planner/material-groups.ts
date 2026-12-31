import { farmPlaceKind } from "#lib/planner/planner-itinerary.js";
import type {
  UpgradeCostsCatalog,
  UpgradeMaterialMeta,
  UpgradeMaterialSource,
  UpgradeMaterialWeekday,
} from "#lib/types/upgrade-costs.js";

const KINDS = ["domain", "weekly", "boss", "enemy", "other"] as const;

/** Materials that come from one place, or ranks of one with no known place. */
export type MaterialGroup = {
  kind: (typeof KINDS)[number];
  name: string;
  /** Boss or enemy portrait, as the catalog names it. */
  icon?: string;
  days?: UpgradeMaterialWeekday[];
  /** Material ids: ranks of one material together, lowest first. */
  materials: string[];
};

/** The highest rank `id` crafts up to. */
function topRank(id: string, catalog: UpgradeCostsCatalog): string {
  const seen = new Set<string>();
  for (let at = id; !seen.has(at);) {
    seen.add(at);
    const next = catalog.materials[at]?.craftIntoId;
    if (next == null) return at;
    at = String(next);
  }
  return id;
}

/** Split a material bag by where to get each one. Every id lands in one group. */
export function groupMaterials(
  materials: Record<string, number>,
  catalog: UpgradeCostsCatalog,
): MaterialGroup[] {
  // The catalog often names the enemy on just one rank, so ask the whole chain.
  const portraits = new Map<string, string>();
  const sources = new Map<
    string,
    { source: UpgradeMaterialSource; meta: UpgradeMaterialMeta }
  >();
  for (const [id, meta] of Object.entries(catalog.materials)) {
    const top = topRank(id, catalog);
    const source = meta.sources?.[0];
    if (source && !sources.has(top)) sources.set(top, { source, meta });
    if (source?.icon && !portraits.has(source.name))
      portraits.set(source.name, source.icon);
  }

  const rows = Object.entries(materials)
    .filter(([, count]) => count > 0)
    .map(([id]) => ({
      id,
      top: topRank(id, catalog),
      rank: catalog.materials[id]?.rankLevel ?? 1,
    }))
    .sort(
      (a, b) =>
        Number(a.top) - Number(b.top) ||
        a.rank - b.rank ||
        Number(a.id) - Number(b.id),
    );

  const groups = new Map<string, MaterialGroup>();
  for (const { id, top } of rows) {
    const found = sources.get(top);
    const name = catalog.materials[id]?.name ?? `Material ${id}`;
    if (!found) {
      const group = groups.get(top) ?? { kind: "other", name, materials: [] };
      group.name = name;
      group.materials.push(id);
      groups.set(top, group);
      continue;
    }
    const { source, meta } = found;
    const kind = farmPlaceKind(source, meta, catalog) ?? "enemy";
    const key = [kind, source.name, ...(source.days ?? [])].join(":");
    const icon = kind === "domain" ? undefined : portraits.get(source.name);
    const group = groups.get(key) ?? {
      kind,
      name: source.name,
      ...(icon ? { icon } : {}),
      ...(source.days?.length ? { days: source.days } : {}),
      materials: [],
    };
    group.materials.push(id);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
      a.name.localeCompare(b.name, "en"),
  );
}
