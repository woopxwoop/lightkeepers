/**
 * Rules:
 * 1. A file's material lands on its one catalog ID or is dropped.
 * 2. What is left is never negative, never over the total and never more with
 *    crafting than without.
 * 3. Owning more never leaves more to get.
 * 4. EXP left matches using up single books.
 * 5. Unknown is never shown as 0 or as finished.
 *
 * Replay with FUZZ_SEED, sample with FUZZ_RUNS.
 */
import type { OwnedMaterials } from "./saved-materials.ts";
import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type { AggregatedUpgradeCosts } from "../types/calculator-goals.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import {
  materialsLeft,
  ownedFromGood,
  type MaterialLeft,
} from "./owned-materials.ts";

/** Names as in the game; each list crafts upwards. */
const CHAINS: [first: number, names: string[]][] = [
  [
    104301,
    ["Teachings of Freedom", "Guide to Freedom", "Philosophies of Freedom"],
  ],
  [112002, ["Slime Condensate", "Slime Secretions", "Slime Concentrate"]],
  [
    114001,
    [
      "Tile of Decarabian's Tower",
      "Debris of Decarabian's City",
      "Fragment of Decarabian's Epic",
      "Scattered Piece of Decarabian's Dream",
    ],
  ],
];
const SINGLE: [id: number, name: string][] = [
  [202, "Mora"],
  [100021, "Wolfhook"],
  [101201, "Onikabuto"],
  [104001, "Wanderer's Advice"],
  [104002, "Adventurer's Experience"],
  [104003, "Hero's Wit"],
  [104011, "Enhancement Ore"],
  [104012, "Fine Enhancement Ore"],
  [104013, "Mystic Enhancement Ore"],
  [113001, "Artificed Spare Clockwork Component — Coppelia"],
];
const NAMES = new Map([
  ...SINGLE,
  ...CHAINS.flatMap(([first, names]) =>
    names.map((name, i): [number, string] => [first + i, name]),
  ),
]);
const items = (rows: [number, number][]) =>
  rows.map(([id, exp]) => ({ id, exp, count: 1 }));
const catalog: UpgradeCostsCatalog = {
  characters: [],
  weapons: [],
  materials: Object.fromEntries(
    [...NAMES].map(([id, name]) => [id, { id, name, icon: "", rankLevel: 1 }]),
  ),
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: {},
    avatarExpItems: items([
      [104003, 20000],
      [104002, 5000],
      [104001, 1000],
    ]),
    weaponExpItems: items([
      [104013, 10000],
      [104012, 2000],
      [104011, 400],
    ]),
  },
};
for (const [first, names] of CHAINS)
  for (let i = 0; i < names.length - 1; i++)
    catalog.materials[first + i]!.craftIntoId = first + i + 1;

const ids = [...NAMES.keys()].map(String);
const PAGES = [
  ["202"],
  ["100021", "101201"],
  ["104011", "104012", "104013"],
  ids.filter((id) => Number(id) > 104_013 || /^10400/.test(id)),
];

/** The scanners' key: words capitalised, symbols gone. */
const pascal = (name: string) =>
  name
    .split(" ")
    .map((word) => word.replace(/[^A-Za-z0-9]/g, ""))
    .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
    .join("");

const seeds = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: Number(process.env.FUZZ_RUNS ?? 2000) }, (_, i) => i);
function fuzz(name: string, check: (int: (n: number) => number) => void) {
  it(name, () => {
    for (const seed of seeds) {
      try {
        check(prng(seed).int);
      } catch (cause) {
        throw new Error(`FUZZ_SEED=${seed} ${name}`, { cause });
      }
    }
  });
}

function anyCosts(int: (n: number) => number): AggregatedUpgradeCosts {
  const materials: Record<string, number> = {};
  for (const id of ids) {
    if (id === "202" || /^1040[01]/.test(id) || int(3) === 0) continue;
    materials[id] = int(12);
  }
  return {
    materials,
    mora: int(3) * 5000,
    characterExp: int(90_000),
    weaponExp: int(40_000),
  };
}
const anyOwned = (int: (n: number) => number): OwnedMaterials =>
  Object.fromEntries(ids.filter(() => int(8) > 0).map((id) => [id, int(20)]));
const rows = (
  left: ReturnType<typeof materialsLeft>,
): [string, MaterialLeft][] => [
  ...Object.entries(left.materials),
  ["mora", left.mora],
  ["characterExp", left.characterExp],
  ["weaponExp", left.weaponExp],
];

fuzz("reads each amount once, and only pages the file has are known", (int) => {
  const file: Record<string, unknown> = {};
  const expected: OwnedMaterials = {};
  for (const page of PAGES) {
    if (int(4) === 0) continue;
    const row = page.map((id) => ({ id, roll: int(5), amount: 1 + int(500) }));
    const read = row.some(({ roll }) => roll > 1);
    for (const { id, roll, amount } of row) {
      if (roll === 0) {
        // Not in the bag.
        if (read) expected[id] = 0;
        continue;
      }
      // An unread count: unknown, whatever the rest of the page says.
      file[pascal(NAMES.get(Number(id))!)] =
        roll === 1 ? [0, -3, null, "", "x", {}, NaN][int(7)] : amount;
      if (roll > 1) expected[id] = amount;
    }
  }
  file.Primogem = 160;
  file.SweetMadame = 3;
  assert.deepEqual(
    ownedFromGood(file, catalog),
    Object.keys(expected).length > 0 ? expected : null,
  );
});

it("knows nothing from a file without materials it can use", () => {
  for (const materials of [undefined, null, {}, [], "Mora", 5, { Primogem: 1 }])
    assert.equal(ownedFromGood(materials, catalog), null);
});

it("leaves ores unknown when a scan stops before them", () => {
  // Inventory Kamera with both its material pages on.
  const owned = ownedFromGood({ Mora: 9, HerosWit: 2, Wolfhook: 1 }, catalog)!;
  assert.equal(owned["104011"], undefined);
  assert.equal(owned["104001"], 0);
  assert.equal(owned["101201"], 0);
  const costs = { materials: {}, mora: 0, characterExp: 1, weaponExp: 1 };
  assert.equal(
    materialsLeft(costs, owned, catalog, false).weaponExp.owned,
    null,
  );
});

it("doesn't add two spellings of a key together, or pass the limit", () => {
  const owned = ownedFromGood(
    { HerosWit: 4, "Hero's Wit": "7", Mora: 1e12 },
    catalog,
  )!;
  assert.equal(owned["104003"], 7);
  assert.equal(owned["202"], 0xffffffff);
});

fuzz("what is left stays within bounds, and crafting only helps", (int) => {
  const costs = anyCosts(int);
  const owned = anyOwned(int);
  const plain = rows(materialsLeft(costs, owned, catalog, false));
  const crafted = rows(materialsLeft(costs, owned, catalog, true));
  assert.deepEqual(
    Object.keys(materialsLeft(costs, owned, catalog, true).materials),
    Object.keys(costs.materials).filter((id) => costs.materials[id]! > 0),
  );
  plain.forEach(([id, row], i) => {
    const other = crafted[i]![1];
    assert.ok(row.left >= 0 && row.left <= row.needed, id);
    assert.ok(other.left >= 0 && other.left <= row.left, id);
    if (id in owned)
      assert.equal(row.left, Math.max(0, row.needed - owned[id]!));
  });
});

fuzz("owning more never leaves more to get", (int) => {
  const costs = anyCosts(int);
  const owned = anyOwned(int);
  const known = Object.keys(owned);
  if (known.length === 0) return;
  const id = known[int(known.length)]!;
  const more = { ...owned, [id]: owned[id]! + 1 + int(9) };
  for (const craft of [false, true]) {
    const before = rows(materialsLeft(costs, owned, catalog, craft));
    const after = rows(materialsLeft(costs, more, catalog, craft));
    before.forEach(([key, { left }], i) =>
      assert.ok(after[i]![1].left <= left, `${key} after more ${id}`),
    );
  }
});

fuzz("EXP left matches using up single books", (int) => {
  const costs = anyCosts(int);
  const owned = Object.fromEntries(ids.map((id) => [id, int(6)]));
  const left = materialsLeft(costs, owned, catalog, int(2) === 0);
  for (const [pool, list] of [
    ["characterExp", catalog.curves.avatarExpItems],
    ["weaponExp", catalog.curves.weaponExpItems],
  ] as const) {
    let need = costs[pool];
    for (const { id, exp } of list)
      for (let i = 0; i < owned[id]!; i++) need = Math.max(0, need - exp);
    assert.equal(left[pool].left, need, pool);
  }
});

fuzz("unknown is never 0 or finished, and blocks crafting", (int) => {
  const costs = anyCosts(int);
  const owned = anyOwned(int);
  const result = materialsLeft(costs, owned, catalog, true);
  for (const [id, row] of Object.entries(result.materials)) {
    if (id in owned) assert.notEqual(row.owned, null, id);
    else
      assert.deepEqual(row, {
        needed: row.needed,
        owned: null,
        left: row.needed,
      });
    const chain = CHAINS.map(([first, names]) =>
      names.map((_, i) => String(first + i)),
    ).find((ranks) => ranks.includes(id));
    if (chain?.some((rank) => !(rank in owned)) && id in owned)
      assert.equal(row.owned, owned[id], `${id} crafted from an unknown rank`);
  }
  for (const [pool, list] of [
    ["characterExp", catalog.curves.avatarExpItems],
    ["weaponExp", catalog.curves.weaponExpItems],
  ] as const) {
    const unknown = list.some(({ id }) => !(id in owned));
    assert.equal(result[pool].owned === null, unknown, pool);
    if (unknown) assert.equal(result[pool].left, costs[pool]);
  }
  assert.equal(result.mora.owned === null, !("202" in owned));
});
