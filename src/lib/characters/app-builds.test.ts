/**
 * The Builds tab for the companion app.
 *
 * The rule, on random recommendations: every image is one the app's content
 * policy allows, every set tile says which pieces it takes, and outdated or
 * missing builds are never passed off as recommendations.
 *
 * Run: pnpm exec tsx --test src/lib/characters/app-builds.test.ts
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import {
  artifactSetByKey,
  ensureEquipmentData,
  weaponByKey,
} from "../equipment/equipment-data.ts";
import { prng } from "../testing/prng.ts";
import type { CharacterKit } from "../types/character-kit.ts";
import type { CharacterIndex } from "../types/investment.ts";
import { appBuilds } from "./app-builds.ts";
import { investTip } from "./invest-cards.ts";
import { investSections } from "./invest-sections.ts";

const kit = {
  title: "Fragrance in Thaw",
  skills: [],
  constellations: [
    { index: 2, name: "Second", icon: "UI_Talent_S_Hutao_02" },
    { index: 1, name: "First", icon: "UI_Talent_S_Hutao_01" },
  ],
} as unknown as Pick<CharacterKit, "title" | "skills" | "constellations">;

/** Every string under an `icon` or `icons` key. */
function images(value: unknown, key = ""): string[] {
  if (typeof value === "string") return /^icons?$/.test(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => images(item, key));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, item]) => images(item, k));
  return [];
}

function randomSummary({ int }: ReturnType<typeof prng>): CharacterIndex {
  const weapons = [...weaponByKey.keys()];
  const sets = [...artifactSetByKey.keys()];
  const pick = (from: string[]) => from[int(from.length)]!;
  const some = <T>(most: number, make: () => T) =>
    Array.from({ length: int(most + 1) }, make);
  const stats = ["critRate_", "critDMG_", "eleMas", "atk_", "pyro_dmg_"];
  const stat = () => ({ key: pick(stats), teams: 1 + int(9) });
  return {
    key: "Test",
    weapons: some(6, () => ({ key: pick(weapons), teams: 1 + int(9) })),
    // A ranking lists a set once.
    sets: [...new Set(some(6, () => pick(sets)))].map((key) => ({
      key,
      count: int(2) ? 4 : 2,
      teams: 1 + int(9),
    })),
    // Two halves of one set would be a 4-piece, never a pair.
    set_pairs: some(2, () => {
      const at = int(sets.length - 2);
      return { sets: [[sets[at]], [sets[at + 1], sets[at + 2]]], teams: 1 };
    }),
    main_stats: {
      sands: some(3, stat),
      goblet: some(3, stat),
      circlet: some(3, stat),
    },
    level_importance: { teams: 3, tier: "high" },
  } as unknown as CharacterIndex;
}

describe("appBuilds", () => {
  it("always has six constellations, in order", () => {
    assert.deepEqual(
      appBuilds(kit, null).constellations.map(({ name }) => name),
      ["First", "Second", "C3", "C4", "C5", "C6"],
    );
  });

  before(() => ensureEquipmentData());

  it("explains every row to invest in, as the site's tooltip does", () => {
    let measured = 0;
    let guided = 0;
    let ascended = 0;
    for (let seed = 0; seed < 300; seed++) {
      const { int } = prng(seed);
      const summary = randomSummary(prng(seed));
      if (int(2)) {
        summary.level_importance = {
          teams: 1 + int(9),
          tier: "high",
          mean_pct_drop: 5,
          median_pct_drop: 5,
          min_pct_drop: 1 + int(3),
          max_pct_drop: 6 + int(9),
        } as unknown as CharacterIndex["level_importance"];
      }
      if (int(2)) {
        summary.ascension_importance = {
          teams: 1 + int(9),
          tier: "modest",
          mean_pct_drop: 3,
          median_pct_drop: 3,
          min_pct_drop: 1,
          max_pct_drop: 4 + int(9),
        } as unknown as CharacterIndex["ascension_importance"];
      }
      const sections = investSections(kit, summary);
      const cards = appBuilds(kit, summary).builds!.invest;
      assert.equal(cards.length, sections.length);
      for (const [i, { kind, rows }] of sections.entries()) {
        assert.deepEqual(
          cards[i]!.rows.map(({ tip }) => tip),
          rows.map((row) => investTip(kind, row)),
          `seed ${seed}`,
        );
        for (const { name, gain, tip } of cards[i]!.rows) {
          if (name === "Ascension 6") {
            assert.equal(tip[0], "Level 80/80 → 80/90");
            ascended++;
          }
          if (name === "Level 90") assert.equal(tip[0], "Level 80 → 90");
          assert.equal(/ DPS across \d+ teams?$/.test(tip[1]!), gain !== null);
          if (gain) measured++;
          else guided++;
        }
      }
    }
    assert.ok(ascended > 50, `${ascended}`);
    assert.ok(measured > 50 && guided > 50, `${measured}/${guided}`);
  });

  it("has nothing to recommend without current builds", () => {
    const summary = randomSummary(prng(1));
    const cases = [
      [null, false],
      [{ ...summary, upToDate: false }, true],
    ] as const;
    for (const [given, outdated] of cases) {
      const result = appBuilds(kit, given);
      assert.equal(result.builds, null);
      assert.equal(result.outdated, outdated);
    }
  });

  it("only sends allowed images and names every piece", () => {
    let tiles = 0;
    let pairs = 0;
    for (let seed = 0; seed < 300; seed++) {
      const { builds } = appBuilds(kit, randomSummary(prng(seed)));
      assert.ok(builds);
      for (const url of images(builds)) {
        assert.ok(
          url.startsWith("https://api.lightkeepers.moe/"),
          `seed ${seed}: ${url}`,
        );
      }
      for (const set of builds.sets) {
        tiles++;
        if (set.wants.length === 2) pairs++;
        const pieces = set.wants.reduce((sum, want) => sum + want.count, 0);
        assert.ok(pieces === 2 || pieces === 4, `seed ${seed}: ${pieces}`);
        assert.equal(set.icons.length, set.wants.length, `seed ${seed}`);
        assert.ok(
          set.wants.every((want) => want.sets.length > 0),
          `seed ${seed}`,
        );
      }
      assert.deepEqual(
        builds.mainStats.map(({ slot }) => slot),
        ["Sands", "Goblet", "Circlet"],
      );
    }
    assert.ok(tiles > 100 && pairs > 20, `${tiles}/${pairs}`);
  });
});
