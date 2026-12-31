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
  loadArtifactGuides,
  weaponByKey,
} from "../equipment/equipment-data.ts";
import { gradedSummaries } from "../server/character-summary.ts";
import { prng } from "../testing/prng.ts";
import type { CharacterKit } from "../types/character-kit.ts";
import type { CharacterIndex } from "../types/investment.ts";
import { appBuilds } from "./app-builds.ts";
import { investTip } from "./invest-cards.ts";
import {
  investSections,
  lowPriorityTalents,
  talentTargets,
} from "./invest-sections.ts";

const kit = {
  rarity: 5,
  title: "Fragrance in Thaw",
  skills: [],
  constellations: [
    { index: 2, name: "Second", icon: "UI_Talent_S_Hutao_02" },
    { index: 1, name: "First", icon: "UI_Talent_S_Hutao_01" },
  ],
} as unknown as Pick<
  CharacterKit,
  "title" | "skills" | "constellations" | "rarity"
>;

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

  it("hides a negligible Xingqiu C2 without falling back to guide rows", () => {
    const summary = randomSummary(prng(1));
    summary.guide_priority = { override: false, constellations: [6] };
    summary.vertical_importance = {
      sig_weapons: [],
      constellations: [
        {
          cons: 2,
          teams: 3,
          tier: "negligible",
          mean_pct_gain: 5.69,
          median_pct_gain: 6.42,
          min_pct_gain: 1.31,
          max_pct_gain: 9.34,
        },
      ],
    };
    const card = (rarity: number) =>
      appBuilds({ ...kit, rarity }, summary).builds!.invest.find(
        ({ title }) => title === "Constellations",
      );
    assert.equal(card(4), undefined);
    const five = card(5)!;
    assert.equal(five.subtitle, "Team damage");
    assert.equal(five.rows[0]!.gain, "+6.4%");
    assert.deepEqual(five.rows[0]!.tip, [
      "C1 → C2",
      "+1.3% to +9.3% DPS across 3 teams",
    ]);
  });

  it("labels guide stopping points without implying a measured step", () => {
    for (const rarity of [4, 5]) {
      for (const override of [false, true]) {
        const character = { ...kit, rarity };
        const rng = prng(rarity);
        const summary = randomSummary(rng);
        const target = override ? 6 : 1 + rng.int(6);
        summary.guide_priority = { override, constellations: [target] };
        if (override) {
          summary.vertical_importance = {
            sig_weapons: [],
            constellations: [
              {
                cons: 2,
                teams: 1,
                tier: "solid",
                mean_pct_gain: 15,
                median_pct_gain: 15,
                min_pct_gain: 15,
                max_pct_gain: 15,
              },
            ],
          };
        }
        const site = investSections(character, summary).find(
          ({ kind }) => kind === "constellation",
        )!;
        const app = appBuilds(character, summary).builds!.invest.find(
          ({ title }) => title === "Constellations",
        )!;
        assert.equal(site.subtitle, undefined);
        assert.equal(site.simMissing, true);
        assert.equal(app.subtitle, undefined);
        assert.equal(app.fromGuide, true);
        assert.equal(app.rows[0]!.rank, `C${target}`);
        assert.equal(app.rows[0]!.gain, null);
        assert.deepEqual(app.rows[0]!.tip, [
          `C${target}`,
          "From the build guide, not simulated.",
        ]);
      }
    }
  });

  it("keeps all five-star steps and only Modest or better four-star steps, in order", () => {
    const tiers = [
      "negligible",
      "modest",
      "solid",
      "high",
      "exceptional",
    ] as const;
    for (let seed = 0; seed < 100; seed++) {
      const rng = prng(seed);
      const summary = randomSummary(rng);
      const constellations = Array.from({ length: 6 }, (_, i) => {
        const gain = rng.int(300) / 10;
        return {
          cons: i + 1,
          teams: 1,
          tier: tiers[rng.int(tiers.length)]!,
          mean_pct_gain: gain,
          median_pct_gain: gain,
          min_pct_gain: gain,
          max_pct_gain: gain,
        };
      });
      summary.vertical_importance = { constellations, sig_weapons: [] };
      for (const rarity of [4, 5]) {
        const expected = [];
        for (const { cons, tier } of constellations) {
          if (rarity === 4 && tier === "negligible") continue;
          expected.push(`C${cons - 1} → C${cons}`);
        }
        const card = appBuilds({ ...kit, rarity }, summary).builds!.invest.find(
          ({ title }) => title === "Constellations",
        );
        assert.deepEqual(
          card?.rows.map((row) => row.tip[0]) ?? [],
          expected,
          `seed ${seed}, rarity ${rarity}`,
        );
      }
    }
  });

  it("adds the site's targets without changing the published app's talent rows", () => {
    let low = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { int } = prng(seed);
      const summary = randomSummary(prng(seed));
      const small = int(3) === 0;
      const drop = (n = small ? 0 : int(18)) => ({
        mean_pct_drop: n,
        median_pct_drop: n,
        min_pct_drop: n,
        max_pct_drop: n,
      });
      if (int(4))
        summary.talent_importance = {
          teams: 2,
          auto: drop(),
          skill: drop(),
          burst: drop(),
          priority: ["skill", "burst", "auto"],
        };
      if (!small)
        summary.guide_priority = {
          override: !!int(2),
          talent_priority: ["burst", "skill"],
          talent_min: { skill: 6 + int(4) },
        };
      if (int(2))
        summary.talent_damage_order = {
          order: ["burst", "skill", "auto"],
          tied: ["skill", "auto"],
          conditional: ["auto"],
        };
      const { talents, invest } = appBuilds(kit, summary).builds!;
      const targets = talentTargets(kit, summary);
      const priority = lowPriorityTalents(targets, summary);
      if (priority) low++;
      assert.deepEqual(talents.lowPriority, priority, `seed ${seed}`);
      assert.deepEqual(
        talents.targets.map(({ name, level }) => [name, level]),
        priority ? [] : targets.map(({ name, level }) => [name, level]),
        `seed ${seed}`,
      );
      const old = investSections(kit, summary).find(
        ({ kind }) => kind === "talent",
      );
      assert.deepEqual(
        invest
          .find(({ title }) => title === "Talents")
          ?.rows.map(({ name, rank, bar, tip }) => [name, rank, bar, tip]),
        old?.rows.map((row) => [
          row.name,
          row.rank ?? null,
          Math.round(row.bar),
          investTip("talent", row),
        ]),
        `seed ${seed}`,
      );
    }
    assert.ok(low > 20 && low < 100);
  });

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

  it("sends the guides' weapons and sets, usable ones marked and last", async () => {
    const guides = await loadArtifactGuides();
    const send = (key: string) =>
      appBuilds(kit, gradedSummaries({})[key]!, guides.get(key)).builds!;
    const vesna = send("Vesna");
    assert.equal(vesna.weapons[0]!.name, "Beyond the Chrysalis");
    assert.deepEqual(
      vesna.weapons.filter((w) => "fallback" in w).map((w) => w.name),
      ["Heretic's Molten Blade", "Finale of the Deep", "Silver Light"],
    );
    assert.deepEqual(
      vesna.sets.map((s) => [s.name, !!s.fallback]),
      [
        ["Scarlet Proof", false],
        ["Viridescent Venerer", false],
        ["Gilded Dreams", true],
        ["A Day Carved From Rising Winds", true],
        ["Gladiator's Finale + Shimenawa's Reminiscence", true],
      ],
    );
    const lohen = send("Lohen").sets;
    assert.deepEqual(
      lohen.flatMap((s) => s.teams ?? []),
      ["Furina teams", "Hydro teams", "Dendro teams", "Electro teams"],
    );
    // No sims and nothing from the game: the guides fill the whole tab.
    const venti = send("Venti");
    assert.equal(venti.weapons[0]!.name, "The Daybreak Chronicles");
    assert.equal(venti.sets[0]!.name, "Viridescent Venerer");
    assert.ok(venti.mainStats.every(({ stats }) => stats.length > 0));
    assert.ok(venti.substats.length > 0);
    assert.deepEqual(
      venti.talents.targets.map(({ level }) => level),
      [8, 6, 1],
    );
    // Her CRIT Rate is only for a Favonius weapon, which is among her picks.
    const iansan = send("Iansan");
    assert.deepEqual(iansan.mainStats[2]!.stats, [
      "ATK%",
      "CRIT Rate (Favonius)",
    ]);
    assert.ok(iansan.substats.some(({ name }) => name === "CRIT Rate"));
    for (const { builds } of [appBuilds(kit, randomSummary(prng(9)))])
      assert.ok(builds!.sets.every((s) => !s.fallback));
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
