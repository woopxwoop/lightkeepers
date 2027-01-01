import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type {
  UpgradeCostsCatalog,
  UpgradeMaterialMeta,
  UpgradeMaterialSource,
} from "../types/upgrade-costs.ts";
import { groupMaterials } from "./material-groups.ts";

function catalogOf(materials: UpgradeMaterialMeta[]): UpgradeCostsCatalog {
  return {
    characters: [],
    weapons: [],
    materials: Object.fromEntries(materials.map((m) => [m.id, m])),
    curves: {
      avatarLevelExp: [],
      weaponLevelExpByRarity: {},
      avatarExpItems: [],
      weaponExpItems: [],
    },
  };
}
const material = (
  id: number,
  name: string,
  rankLevel: number,
  source?: UpgradeMaterialSource,
  craftIntoId?: number,
): UpgradeMaterialMeta => ({
  id,
  name,
  icon: "",
  rankLevel,
  ...(source ? { sources: [source] } : {}),
  ...(craftIntoId ? { craftIntoId } : {}),
});

it("names where each material comes from", () => {
  const book = { kind: "domain", name: "Forsaken Rift" } as const;
  const catalog = catalogOf([
    // Only the lowest rank names the enemy, as in the real catalog.
    material(1, "Damaged Mask", 1, { kind: "common", name: "Hilichurl" }, 2),
    material(2, "Stained Mask", 2, undefined, 3),
    material(3, "Ominous Mask", 3),
    material(11, "Freedom", 4, { ...book, days: ["Mon", "Thu", "Sun"] }),
    material(12, "Ballad", 4, { ...book, days: ["Wed", "Sat", "Sun"] }),
    // The catalog calls this weekly boss a world boss.
    material(20, "Tail of Boreas", 5, { kind: "boss", name: "Boreas" }),
    material(21, "Hoarfrost Core", 4, { kind: "boss", name: "Regisvine" }),
    material(30, "Jade Sliver", 2, undefined, 31),
    material(31, "Jade Chunk", 4, undefined, 32),
    material(32, "Jade Gemstone", 5),
    material(40, "Cecilia", 1),
  ]);
  const bag = { 3: 1, 2: 1, 11: 1, 12: 1, 20: 1, 21: 1, 30: 1, 31: 1, 40: 1 };
  assert.deepEqual(groupMaterials({ ...bag, 1: 0, 99: 1 }, catalog), [
    {
      kind: "domain",
      name: "Forsaken Rift",
      days: ["Mon", "Thu", "Sun"],
      materials: ["11"],
    },
    {
      kind: "domain",
      name: "Forsaken Rift",
      days: ["Wed", "Sat", "Sun"],
      materials: ["12"],
    },
    { kind: "weekly", name: "Boreas", materials: ["20"] },
    { kind: "boss", name: "Regisvine", materials: ["21"] },
    { kind: "enemy", name: "Hilichurl", materials: ["2", "3"] },
    { kind: "other", name: "Cecilia", materials: ["40"] },
    { kind: "other", name: "Jade Chunk", materials: ["30", "31"] },
    { kind: "other", name: "Material 99", materials: ["99"] },
  ]);
});

it("puts every needed material in one group, with its other ranks", () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const { int } = prng(seed);
    const families: string[][] = [];
    const rows: UpgradeMaterialMeta[] = [];
    for (let f = 0; f < 1 + int(8); f++) {
      const size = 1 + int(4);
      const sourced = int(size + 1);
      const ids = Array.from({ length: size }, (_, i) => f * 10 + i + 1);
      // Ids do not always rise with rank.
      if (int(2)) ids.reverse();
      families.push(ids.map(String));
      ids.forEach((id, i) => {
        const source: UpgradeMaterialSource | undefined =
          i === sourced
            ? {
                kind: (
                  ["domain", "weekly", "boss", "elite", "common"] as const
                )[int(5)]!,
                name: `Place ${int(4)}`,
                ...(int(2) ? { icon: `Art ${int(3)}` } : {}),
                ...(int(2) ? { days: [int(2) ? "Mon" : "Tue"] } : {}),
              }
            : undefined;
        rows.push(material(id, `M${id}`, i + 1, source, ids[i + 1]));
      });
    }
    // Catalog order must not matter.
    const catalog = catalogOf(rows.filter(() => int(20) > 0));
    const bag = Object.fromEntries(rows.map((m) => [m.id, int(3)]));
    const groups = groupMaterials(bag, catalog);
    const needed = Object.keys(bag).filter((id) => bag[id]! > 0);
    assert.deepEqual(
      groups.flatMap((g) => g.materials).sort(),
      needed.sort(),
      `seed ${seed}`,
    );
    // A boss or enemy has the first portrait the catalog gives its name.
    for (const group of groups) {
      const placed = group.kind !== "domain" && group.kind !== "other";
      const portrait = Object.values(catalog.materials)
        .flatMap((m) => m.sources ?? [])
        .find(({ name, icon }) => name === group.name && icon)?.icon;
      assert.equal(group.icon, placed ? portrait : undefined, `seed ${seed}`);
    }
    for (const ids of families) {
      // A rank missing from the catalog breaks the chain there.
      if (ids.some((id) => !catalog.materials[id])) continue;
      const wanted = ids.filter((id) => bag[id]! > 0);
      const home = groups.filter((g) =>
        g.materials.some((id) => wanted.includes(id)),
      );
      assert.ok(home.length <= 1, `seed ${seed}`);
      if (!home[0]) continue;
      assert.deepEqual(
        home[0].materials.filter((id) => wanted.includes(id)),
        wanted,
        `seed ${seed}`,
      );
      const source = ids
        .map((id) => catalog.materials[id]!.sources?.[0])
        .find(Boolean);
      assert.equal(home[0].kind === "other", !source, `seed ${seed}`);
      if (source) {
        assert.equal(home[0].name, source.name, `seed ${seed}`);
        assert.deepEqual(home[0].days, source.days, `seed ${seed}`);
      }
    }
  }
});
