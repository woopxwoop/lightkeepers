/**
 * Characters for the companion app (docs/sync-characters.md).
 *
 * The rule, on random rosters and Builds: the suggested goal is exactly the
 * goal an add then saves, and nobody is shown as owned, or with levels, that
 * the player didn't save. Worn artifacts come over whole, and only their own.
 *
 * Run: pnpm exec tsx --test src/lib/server/sync-characters.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Character, InventoryArtifact } from "../definitions.ts";
import { goalRowSummary } from "../planner/goal-row.ts";
import { prng } from "../testing/prng.ts";
import type { CalculatorGoal } from "../types/calculator-goals.ts";
import type { CharacterIndex } from "../types/investment.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";
import { saveGoalEdit } from "./goal-edit.ts";
import { syncCharacters } from "./sync-characters.ts";

const track = { proudSkillGroupId: 0, levels: [] };
const promotes = [20, 40, 50, 60, 70, 80, 90].map(
  (unlockMaxLevel, promoteLevel) => ({
    promoteLevel,
    unlockMaxLevel,
    mora: 0,
    items: [],
  }),
);
const planned = (name_id: string, name: string, element: string) => ({
  name_id,
  game_id: 1,
  name,
  element,
  avatarPromoteId: 1,
  promotes,
  talents: { normal: track, skill: track, burst: track },
});
const catalog: UpgradeCostsCatalog = {
  characters: [
    planned("Hutao", "Hu Tao", "Pyro"),
    planned("Albedo", "Albedo", "Geo"),
    planned("PlayerBoy-Pyro", "Traveler (Pyro)", "Pyro"),
    planned("PlayerBoy-Geo", "Traveler (Geo)", "Geo"),
  ],
  weapons: [],
  materials: {},
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: {},
    avatarExpItems: [],
    weaponExpItems: [],
  },
};
const row = (name_id: string, name: string, element: string, type: string) =>
  ({
    name_id,
    name,
    element,
    weapon_type: type,
    rarity: 5,
    released_at: "2020-09-28",
  }) as unknown as Character;
const rows = [
  row("Hutao", "Hu Tao", "Pyro", "WEAPON_POLE"),
  row("Albedo", "Albedo", "Geo", "WEAPON_SWORD_ONE_HAND"),
  row("PlayerBoy", "Traveler", "Anemo", "WEAPON_SWORD_ONE_HAND"),
];

const levels = (level: number, ascension: number) => ({
  level,
  ascension,
  constellation: 1,
  talents: { normal: 6, skill: 8, burst: 7 },
  weapon: null,
});
type Saved = {
  name_id: string;
  isOwned: boolean;
  progress: ReturnType<typeof levels> | null;
};

const homa = {
  key: "StaffOfHoma",
  level: 80,
  ascension: 5,
  refinement: 1,
  location: "HuTao",
  lock: true,
};
const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"] as const;
const piece = (
  setKey: string,
  slotKey: (typeof SLOTS)[number],
  mainStatKey: string,
  substats: InventoryArtifact["substats"],
  rest: Partial<InventoryArtifact> = {},
): InventoryArtifact => ({
  setKey,
  slotKey,
  rarity: 5,
  level: 20,
  mainStatKey,
  substats,
  location: "HuTao",
  lock: true,
  ...rest,
});
const pieces = [
  piece("CrimsonWitchOfFlames", "flower", "hp", [
    { key: "critRate_", value: 10.5 },
    { key: "critDMG_", value: 14 },
    { key: "eleMas", value: 40 },
    { key: "atk_", value: 5.8 },
  ]),
  piece("CrimsonWitchOfFlames", "plume", "atk", [
    { key: "critDMG_", value: 21 },
    { key: "hp_", value: 9.9 },
  ]),
  piece("ShimenawasReminiscence", "sands", "hp_", []),
];

function sources(
  roster: Saved[] | null,
  summary: (simKey: string) => CharacterIndex | null = () => null,
  artifacts: InventoryArtifact[] = pieces,
) {
  return {
    roster: {
      async read(_userId: string, column: string) {
        const data =
          column === "roster"
            ? roster
            : column === "weapons"
              ? [homa]
              : artifacts;
        return { data, rev: "r", error: null };
      },
    },
    catalog: async () => catalog,
    characters: async () => rows,
    summaries: async () => summary,
  };
}

async function read(
  roster: Saved[] | null,
  summary?: Parameters<typeof sources>[1],
  artifacts?: InventoryArtifact[],
) {
  const { data, error } = await syncCharacters(
    sources(roster, summary, artifacts),
    "u",
  );
  assert.equal(error, null);
  assert.ok(data);
  const by = (id: string) => data.characters.find((c) => c.id === id)!;
  return { data, by };
}

const builds = {
  talent_importance: { teams: 5, skill: { tier: "high" } },
  level_importance: { teams: 5, tier: "high" },
} as unknown as CharacterIndex;

describe("syncCharacters", () => {
  it("sends the final ER text including two different set bonuses", async () => {
    const { by } = await read(
      [{ name_id: "Hutao", isOwned: true, progress: levels(90, 6) }],
      undefined,
      [
        piece("TheExile", "flower", "hp", [], { rarity: 3, level: 0 }),
        piece("TheExile", "plume", "atk", [], { rarity: 4, level: 0 }),
        piece("EmblemOfSeveredFate", "sands", "hp_", []),
        piece("EmblemOfSeveredFate", "goblet", "pyro_dmg_", [
          { key: "enerRech_", value: 5.2 },
        ]),
      ],
    );
    assert.equal(
      by("Hutao").progress?.stats.find((s) => s.name === "Energy Recharge")
        ?.text,
      "145.2%",
    );
  });

  it("matches the documented example", async () => {
    const { data } = await read(
      [{ name_id: "Hutao", isOwned: true, progress: levels(80, 5) }],
      (key) => (key === "HuTao" ? builds : null),
      [...pieces, piece("OceanHuedClam", "circlet", "heal_", [])],
    );
    const example = JSON.parse(
      readFileSync(
        new URL("../../../docs/sync-characters.example.json", import.meta.url),
        "utf8",
      ),
    );
    assert.deepEqual(JSON.parse(JSON.stringify(data)), example);
  });

  it("keeps the Traveler to one entry, with a goal per element", async () => {
    const { by } = await read([
      { name_id: "PlayerBoy", isOwned: true, progress: levels(90, 6) },
    ]);
    const traveler = by("PlayerBoy");
    assert.equal(traveler.element, null);
    assert.equal(traveler.progress?.level, 90);
    assert.equal(traveler.progress?.talents, null);
    assert.equal(traveler.progress?.constellation, null);
    // Saved without an element, so nobody knows whose they are.
    assert.deepEqual(traveler.progress?.elements, []);
    // The game shows 10,875 HP at level 90 without gear.
    assert.equal(traveler.progress?.stats[0]?.text, "10,875");
    assert.deepEqual(
      traveler.goals.map((goal) => goal.item),
      ["PlayerBoy-Pyro", "PlayerBoy-Geo"],
    );
  });

  it("sends the Traveler's elements, the selected one first", async () => {
    const other = {
      constellation: 4,
      talents: { normal: 1, skill: 9, burst: 9 },
    };
    const { by } = await read([
      {
        name_id: "PlayerBoy",
        isOwned: true,
        progress: {
          ...levels(90, 6),
          element: "Pyro",
          otherElements: { Anemo: other },
        } as Saved["progress"],
      },
    ]);
    const { constellation, talents } = levels(90, 6);
    assert.deepEqual(by("PlayerBoy").progress?.elements, [
      { element: "Pyro", selected: true, constellation, talents },
      { element: "Anemo", selected: false, ...other },
    ]);
    assert.equal(by("PlayerBoy").progress?.constellation, null);
  });

  it("sends each worn piece once, whole, and only its owner's", async () => {
    const SUBS = ["hp", "atk", "eleMas", "critRate_", "critDMG_", "enerRech_"];
    const NAMES = ["HP", "ATK", "Elemental Mastery", "CRIT", "CRIT", "Energy"];
    const owners: [string, string][] = [
      ["Hutao", "HuTao"],
      ["Albedo", "Albedo"],
      ["PlayerBoy", "Traveler"],
    ];
    let worn = 0;
    for (let seed = 0; seed < 400; seed++) {
      const { int } = prng(seed);
      const some = (location: string, slot: (typeof SLOTS)[number]) =>
        piece(
          "CrimsonWitchOfFlames",
          slot,
          "eleMas",
          SUBS.filter(() => int(2))
            .slice(0, 4)
            .map((key) => ({ key, value: (10 + int(300)) / 10 })),
          { location, level: int(21), rarity: 4 + int(2) },
        );
      const inventory = ["", ...owners.map(([, location]) => location)]
        .flatMap((location) =>
          SLOTS.filter(() => int(3)).map((slot) => some(location, slot)),
        )
        .map((item) => ({ item, at: int(1000) }))
        .sort((a, b) => a.at - b.at)
        .map(({ item }) => item);
      const { by } = await read(
        owners.map(([name_id]) => ({
          name_id,
          isOwned: true,
          progress: levels(90, 6),
        })),
        undefined,
        inventory,
      );
      for (const [id, location] of owners) {
        const at = `seed ${seed}, ${id}`;
        const { artifacts, stats } = by(id).progress!;
        const own = SLOTS.flatMap((slot) =>
          inventory.filter(
            (a) => a.location === location && a.slotKey === slot,
          ),
        );
        worn += own.length;
        assert.deepEqual(
          artifacts.map(({ slot, level, rarity }) => [slot, level, rarity]),
          own.map(({ slotKey, level, rarity }) => [slotKey, level, rarity]),
          at,
        );
        for (const [i, { substats }] of artifacts.entries()) {
          const saved = own[i]!.substats;
          assert.equal(substats.length, saved.length, at);
          for (const [j, { name, text }] of substats.entries()) {
            const { key, value } = saved[j]!;
            assert.equal(text.endsWith("%"), key.endsWith("_"), at);
            assert.equal(parseFloat(text), value, at);
            assert.ok(name.startsWith(NAMES[SUBS.indexOf(key)]!), at);
          }
        }
        // The totals count exactly the pieces shown: none of them has
        // any mastery of their own.
        const shown = artifacts
          .flatMap(({ main, substats }) => [main, ...substats])
          .filter(({ name }) => name === "Elemental Mastery")
          .reduce((sum, { text }) => sum + parseFloat(text), 0);
        const total = stats.find(({ name }) => name === "Elemental Mastery")!;
        const mastery = Number(total.text.replaceAll(",", ""));
        assert.ok(Math.abs(mastery - shown) <= 3, `${at}: ${mastery}/${shown}`);
      }
    }
    assert.ok(worn > 1000);
  });

  it("still lists everyone when Builds can't be read", async (t) => {
    t.mock.method(console, "error", () => {});
    const { data } = await syncCharacters(
      {
        ...sources([]),
        summaries: () => Promise.reject(new Error("CDN")),
      },
      "u",
    );
    assert.equal(data?.characters.length, rows.length);
    assert.ok(
      data?.characters.every((c) => c.goals.every((g) => !g.suggested)),
    );
  });

  it("reports a failed read instead of an empty roster", async () => {
    for (const broken of ["roster", "weapons", "artifacts"]) {
      const from = sources([]);
      const failed = {
        ...from,
        roster: {
          read: async (_userId: string, column: string) => ({
            data: null,
            rev: null,
            error: column === broken ? { message: "down" } : null,
          }),
        },
      };
      const { data, error } = await syncCharacters(
        failed as unknown as typeof from,
        "u",
      );
      assert.equal(data, null, broken);
      assert.ok(error, broken);
    }
  });

  it("shows only what was saved, and suggests what an add makes", async () => {
    const tiers = ["exceptional", "high", "solid", "modest", "negligible"];
    let suggestions = 0;
    let silent = 0;
    for (let seed = 0; seed < 400; seed++) {
      const { int } = prng(seed);
      const importance = () =>
        int(4) ? { teams: int(3), tier: tiers[int(5)] } : undefined;
      const summaries = new Map<string, CharacterIndex | null>();
      const summary = (key: string) => {
        if (!summaries.has(key)) {
          summaries.set(
            key,
            int(5)
              ? ({
                  upToDate: int(6) > 0,
                  level_importance: importance(),
                  ascension_importance: importance(),
                  talent_importance: int(4)
                    ? {
                        teams: int(3),
                        auto: { tier: tiers[int(5)] },
                        skill: { tier: tiers[int(5)] },
                        burst: { tier: tiers[int(5)] },
                      }
                    : undefined,
                } as unknown as CharacterIndex)
              : null,
          );
        }
        return summaries.get(key)!;
      };
      const roster: Saved[] = rows
        .filter(() => int(4))
        .map(({ name_id }) => {
          const ascension = int(7);
          const low = [1, 20, 40, 50, 60, 70, 80][ascension]!;
          const high = promotes[ascension]!.unlockMaxLevel;
          return {
            name_id,
            isOwned: int(4) > 0,
            progress: int(4)
              ? levels(low + int(high - low + 1), ascension)
              : null,
          };
        });
      const from = sources(roster, summary);
      const { data } = await read(roster, summary);
      assert.equal(data.hasRoster, roster.length > 0);

      for (const character of data.characters) {
        const saved = roster.find((r) => r.name_id === character.id);
        const at = `seed ${seed}, ${character.id}`;
        assert.equal(character.owned, saved?.isOwned === true, at);
        const real = saved?.isOwned ? saved.progress : null;
        assert.equal(
          character.progress?.level ?? null,
          real?.level ?? null,
          at,
        );

        for (const goal of character.goals) {
          let stored: CalculatorGoal[] = [];
          const result = await saveGoalEdit(
            {
              ...from,
              goals: {
                read: async () => ({ data: [], rev: "g", error: null }),
                write: async (_userId, columns) => {
                  stored = columns.goals as CalculatorGoal[];
                  return { status: "written", rev: "h" };
                },
              },
              builds: async (key) => summary(key),
              audit: async () => assert.fail("unexpected audit"),
            },
            {
              userId: "u",
              edit: {
                edit: "add",
                id: "a",
                kind: "character",
                item: goal.item,
              },
            },
          );
          assert.equal(result.status, "ok", at);
          const made = goalRowSummary(stored[0]!, catalog);
          if (goal.suggested) {
            suggestions++;
            assert.equal(goal.suggested, made, at);
          } else {
            silent++;
          }
        }
      }
    }
    assert.ok(suggestions > 200 && silent > 200, `${suggestions}/${silent}`);
  });
});
