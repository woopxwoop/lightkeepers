import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import {
  createCharacterGoal,
  createWeaponGoal,
} from "#lib/planner/calculator-goals.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
import { prng } from "#lib/testing/prng.js";
import { syncGoals } from "./sync-goals.ts";

const track = { proudSkillGroupId: 1, levels: [] };
const promotes = [
  {
    promoteLevel: 1,
    mora: 5000,
    unlockMaxLevel: 40,
    items: [{ id: 100058, count: 3 }],
  },
];
const catalog: UpgradeCostsCatalog = {
  characters: [
    {
      name_id: "test",
      game_id: 1,
      name: "Furina",
      element: "Pyro",
      avatarPromoteId: 1,
      promotes,
      talents: { normal: track, skill: track, burst: track },
    },
  ],
  weapons: [
    {
      id: 1,
      name: "Sword",
      icon: "",
      rankLevel: 4,
      weaponPromoteId: 1,
      promotes,
    },
  ],
  materials: {
    "100058": {
      id: 100058,
      name: "Sweet Flower",
      icon: "UI_ItemIcon_100058",
      rankLevel: 1,
    },
    "104003": {
      id: 104003,
      name: "Hero's Wit",
      icon: "UI_ItemIcon_104003",
      rankLevel: 4,
    },
    "104013": {
      id: 104013,
      name: "Mystic Enhancement Ore",
      icon: "",
      rankLevel: 3,
    },
  },
  curves: {
    avatarLevelExp: [0, 1000],
    weaponLevelExpByRarity: { "4": [0, 400] },
    avatarExpItems: [{ id: 104003, count: 1, exp: 20000 }],
    weaponExpItems: [{ id: 104013, count: 1, exp: 10000 }],
  },
};
const character = createCharacterGoal("test", { id: "goal-1", starred: true });
const weapon = createWeaponGoal(1, { id: "b", starred: true });
const ignored = createWeaponGoal(1, { id: "c" });

const portrait =
  "https://api.lightkeepers.moe/genshin/ui/UI_AvatarIcon_test.webp";
const summaries = [
  {
    id: "goal-1",
    name: "Furina",
    kind: "character",
    item: "test",
    starred: true,
    summary: "Lv 1/20 → 70/70",
    start: character.start,
    target: character.target,
    icon: portrait,
  },
  {
    id: "b",
    name: "Sword",
    kind: "weapon",
    item: "1",
    starred: true,
    summary: "Lv 1/20 → 90/90",
    start: weapon.start,
    target: weapon.target,
  },
  {
    id: "c",
    name: "Sword",
    kind: "weapon",
    item: "1",
    starred: false,
    summary: "Lv 1/20 → 90/90",
    start: ignored.start,
    target: ignored.target,
  },
];

it("combines shared materials and Mora from stars and keeps EXP pools separate", async () => {
  assert.deepEqual(
    await syncGoals([character, weapon, ignored], async () => catalog),
    {
      goals: summaries,
      mora: 10000,
      materials: [
        {
          id: "100058",
          name: "Sweet Flower",
          amount: 6,
          icon: "https://api.lightkeepers.moe/genshin/ui/UI_ItemIcon_100058.webp",
        },
      ],
      groups: [{ kind: "other", name: "Sweet Flower", materials: ["100058"] }],
      crafting: [],
      exp: [
        {
          kind: "character",
          amount: 1000,
          items: [
            {
              name: "Hero's Wit",
              value: 20000,
              icon: "https://api.lightkeepers.moe/genshin/ui/UI_ItemIcon_104003.webp",
            },
          ],
        },
        {
          kind: "weapon",
          amount: 400,
          items: [{ name: "Mystic Enhancement Ore", value: 10000 }],
        },
      ],
    },
  );
});
it("sends a full portrait URL for an enemy, and none when it can't", async () => {
  const flower = catalog.materials["100058"]!;
  const groups = async (icon?: string) => {
    const source = { kind: "common", name: "Slime", ...(icon && { icon }) };
    const materials = {
      ...catalog.materials,
      "100058": { ...flower, sources: [source] },
    } as UpgradeCostsCatalog["materials"];
    return (
      await syncGoals([character], async () => ({ ...catalog, materials }))
    ).groups;
  };
  const slime = { kind: "enemy", name: "Slime", materials: ["100058"] };
  assert.deepEqual(await groups("UI_MonsterIcon_Slime"), [
    {
      ...slime,
      icon: "https://api.lightkeepers.moe/genshin/ui/UI_MonsterIcon_Slime.webp",
    },
  ]);
  assert.deepEqual(await groups(), [slime]);
  assert.deepEqual(await groups("not an icon"), [slime]);
});
it("returns empty totals without loading costs when no goals exist", async () => {
  for (const data of [null, []])
    assert.deepEqual(await syncGoals(data, async () => assert.fail()), {
      goals: [],
      mora: 0,
      materials: [],
      groups: [],
      crafting: [],
      exp: [],
    });
});
it("matches the documented response shape and omits zero EXP", async () => {
  const example = JSON.parse(
    readFileSync(
      new URL("../../../docs/sync-goals.example.json", import.meta.url),
      "utf8",
    ),
  );
  const result = await syncGoals([character], async () => catalog);
  assert.deepEqual(result, {
    ...example,
    goals: [{ ...example.goals[0], item: "test", icon: portrait }],
    mora: 5000,
    materials: [
      {
        ...example.materials[0],
        id: "100058",
        amount: 3,
        icon: example.materials[0].icon.replace(".png", ".webp"),
      },
    ],
    groups: [
      {
        ...example.groups.find((g: { kind: string }) => g.kind === "other"),
        materials: ["100058"],
      },
    ],
    exp: [
      {
        ...example.exp[0],
        amount: 1000,
        items: [
          {
            ...example.exp[0].items[0],
            icon: example.exp[0].items[0].icon.replace(".png", ".webp"),
          },
        ],
      },
    ],
  });
});

it("sends the ranks that craft up to the highest one needed", async () => {
  const rank = (id: number, craftIntoId?: number) => ({
    id,
    name: `Rank ${id}`,
    icon: "",
    rankLevel: id,
    ...(craftIntoId ? { craftIntoId } : {}),
  });
  /** The flower the goal needs, with this many ranks under and over it. */
  const crafting = async (under: number, over: number) => {
    const ids = [
      ...Array.from({ length: under }, (_, i) => i + 1),
      100058,
      ...Array.from({ length: over }, (_, i) => 200000 + i),
    ];
    const materials = Object.fromEntries(
      ids.map((id, i) => [String(id), rank(id, ids[i + 1])]),
    );
    const result = await syncGoals([character], async () => ({
      ...catalog,
      materials: { ...catalog.materials, ...materials },
    }));
    return result.crafting;
  };
  assert.deepEqual(await crafting(2, 1), [
    [
      { id: "1", name: "Rank 1" },
      { id: "2", name: "Rank 2" },
      { id: "100058", name: "Rank 100058" },
    ],
  ]);
  assert.deepEqual(await crafting(0, 2), []);
});

it("names a material the catalog lacks instead of failing", async () => {
  const goals = await syncGoals([character], async () => ({
    ...catalog,
    materials: {
      "104003": catalog.materials["104003"],
    },
  }));
  assert.deepEqual(goals.materials, [
    { id: "100058", name: "Material 100058", amount: 3 },
  ]);
});

it("lists all goals for every scope, including a deleted selection", async () => {
  const data = [character, weapon, ignored];
  const load = async () => catalog;
  const all = await syncGoals(data, load, { scope: "all" });
  assert.deepEqual(all.goals, summaries);
  assert.equal(all.mora, 15000);
  assert.equal(all.materials[0].amount, 9);
  const selected = await syncGoals(data, load, {
    scope: "goal",
    goal: ignored.id,
  });
  assert.deepEqual(selected.goals, summaries);
  assert.equal(selected.mora, 5000);
  assert.deepEqual(
    selected.exp.map((e) => e.kind),
    ["weapon"],
  );
  assert.deepEqual(
    await syncGoals(data, load, { scope: "goal", goal: "gone" }),
    {
      goals: summaries,
      mora: 0,
      materials: [],
      groups: [],
      crafting: [],
      exp: [],
    },
  );
  assert.deepEqual(await syncGoals([ignored], load), {
    goals: [summaries[2]],
    mora: 0,
    materials: [],
    groups: [],
    crafting: [],
    exp: [],
  });
});

it("keeps goals without catalog rows selectable", async () => {
  const result = await syncGoals([character, weapon], async () => ({
    ...catalog,
    characters: [],
    weapons: [],
  }));
  assert.deepEqual(
    result.goals.map((g) => g.name),
    ["test", "Weapon 1"],
  );
  assert.equal(result.mora, 0);
});

/** The totals of a scope, from the answer for all goals and each one's needs. */
function pick(
  all: Totals,
  included: (goal: Totals["goals"][number]) => boolean,
) {
  const needs = all.goals.filter(included).map((goal) => all.needs![goal.id]!);
  const sum = (amount: (need: (typeof needs)[number]) => number) =>
    needs.reduce((total, need) => total + amount(need), 0);
  const materials = all.materials
    .map((m) => ({ ...m, amount: sum((n) => n.materials[m.id] ?? 0) }))
    .filter((m) => m.amount > 0);
  const names = new Map(materials.map((m) => [m.id, m.name]));
  return {
    goals: all.goals,
    mora: sum((n) => n.mora),
    materials,
    groups: all.groups
      .map((group) => {
        const ids = group.materials.filter((id) => names.has(id));
        // Nothing but its highest rank names a group without a place.
        const name = group.kind === "other" && names.get(ids.at(-1) ?? "");
        return { ...group, ...(name ? { name } : {}), materials: ids };
      })
      .filter((group) => group.materials.length),
    crafting: all.crafting
      .map((chain) =>
        chain.slice(0, 1 + chain.findLastIndex(({ id }) => names.has(id))),
      )
      .filter((chain) => chain.length > 1),
    exp: all.exp
      .map((e) => ({ ...e, amount: sum((n) => n.exp[e.kind]) }))
      .filter((e) => e.amount > 0),
  };
}
type Totals = Awaited<ReturnType<typeof syncGoals>>;

/**
 * For any goals and any scope, adding up `needs` gives the totals the site
 * sends for that scope: EXP, groups and crafting too.
 */
it("lets the app total any scope from one answer", async () => {
  const { int } = prng(37);
  const flower = catalog.materials["100058"]!;
  // Chains of three ranks, each with an enemy, a domain day or no place. As in
  // the game, no two places share a name and day, and ranks share a first word.
  const ranks = Array.from({ length: 24 }, (_, i) => {
    const chain = Math.floor(i / 3);
    const day = ["Mon", "Tue", "Wed"][Math.floor(chain / 3)];
    const sources = [
      [{ kind: "common", name: `Enemy ${chain % 2}` }],
      [{ kind: "domain", name: "Domain", days: [day] }],
      undefined,
    ][chain % 3];
    return {
      ...flower,
      id: i + 1,
      name: `Chain${chain} ${i % 3}`,
      rankLevel: (i % 3) + 1,
      ...(i % 3 < 2 ? { craftIntoId: i + 2 } : {}),
      ...(sources ? { sources } : {}),
    };
  });
  let crafted = 0;
  for (let run = 0; run < 300; run++) {
    const row = () => [
      {
        ...promotes[0]!,
        mora: int(3) * 1000,
        items: Array.from({ length: 1 + int(4) }, () => ({
          id: 1 + int(ranks.length),
          count: 1 + int(5),
        })),
      },
    ];
    const source = {
      ...catalog,
      materials: {
        ...catalog.materials,
        ...Object.fromEntries(ranks.map((rank) => [String(rank.id), rank])),
      },
      characters: [0, 1, 2].map((i) => ({
        ...catalog.characters[0]!,
        name_id: `c${i}`,
        promotes: row(),
      })),
      weapons: [1, 2, 3].map((id) => ({
        ...catalog.weapons[0]!,
        id,
        promotes: row(),
      })),
    } as UpgradeCostsCatalog;
    const goals = Array.from({ length: int(6) }, (_, i) => {
      const starred = int(2) ? ({ starred: true } as const) : {};
      const options = { id: `goal-${i}`, ...starred };
      // One the catalog lacks needs nothing.
      return int(2)
        ? createCharacterGoal(`c${int(4)}`, options)
        : createWeaponGoal(1 + int(4), options);
    });
    const load = async () => source;
    const all = await syncGoals(goals, load, { scope: "all" }, { needs: true });
    const same = async (
      scope: Parameters<typeof syncGoals>[2],
      included: Parameters<typeof pick>[1],
    ) => {
      const sent = await syncGoals(goals, load, scope);
      assert.ok(!("needs" in sent));
      assert.deepEqual(pick(all, included), sent, `run ${run}`);
      crafted += sent.crafting.length;
    };
    await same({ scope: "all" }, () => true);
    await same({ scope: "starred" }, (goal) => goal.starred);
    for (const { id } of goals)
      await same({ scope: "goal", goal: id }, (goal) => goal.id === id);
  }
  assert.ok(crafted > 500);
});
