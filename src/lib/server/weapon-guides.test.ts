/**
 * Weapon guides (ADR-0050).
 *
 * The rule, for random sims and guides: the Builds tab lists every simmed
 * weapon in its own order, each guide weapon once, and one the sims lack right
 * after the nearest better guide weapon they have. One the guide calls usable
 * is only ever usable, simmed or not. The simmed list itself
 * never changes, so the audit can't take a guide for sims.
 *
 * Run: pnpm exec tsx --test src/lib/server/weapon-guides.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  recommendedWeapons,
  weaponPicks,
} from "../characters/character-builds.ts";
import characterBases from "../data/character-bases.json" with { type: "json" };
import {
  ensureBaseStatData,
  ensureEquipmentData,
  loadArtifactGuides,
  weaponByKey,
} from "../equipment/equipment-data.ts";
import { plannerTargetFromBuilds } from "../planner/planner-targets.ts";
import { buildNextRows, gradeAuditRoster } from "../roster/audit-grades.ts";
import { INVENTORY_ARTIFACT_SLOTS } from "../roster/roster-build-card.ts";
import { prng } from "../testing/prng.ts";
import type { CharacterOwned } from "../definitions.ts";
import type { CharacterIndex, GuideWeapon } from "../types/investment.ts";
import { getCharacterSummary, gradedSummaries } from "./character-summary.ts";
import { emptySummary } from "./game-builds.ts";
import { TALENT_GUIDES } from "./talent-guides.ts";
import { WEAPON_GUIDES, withWeaponGuide } from "./weapon-guides.ts";

await Promise.all([ensureEquipmentData(), ensureBaseStatData()]);
const noStars = () => 0;

const TYPES: Record<string, string> = {
  Anastasya: "BOW",
  Danica: "CLAYMORE",
  Vesna: "SWORD_ONE_HAND",
  Lohen: "POLE",
  Nefer: "CATALYST",
  Mitya: "CATALYST",
  Valeriy: "SWORD_ONE_HAND",
  Venti: "BOW",
  Iansan: "POLE",
  Cyno: "POLE",
  Klee: "CATALYST",
  YumemizukiMizuki: "CATALYST",
  Kachina: "POLE",
};

/** The rule read literally: place one weapon at a time. */
function slowBest(simmed: string[], guide: GuideWeapon[]): string[] {
  const list = [...simmed];
  const placed = new Map<string | undefined, number>();
  for (const [i, { key, fallback }] of guide.entries()) {
    if (fallback || simmed.includes(key)) continue;
    const better = guide
      .slice(0, i)
      .map((weapon) => weapon.key)
      .findLast((k) => simmed.includes(k));
    // Behind the ones already put in the same place.
    const before = placed.get(better) ?? 0;
    const at = better === undefined ? 0 : list.indexOf(better) + 1;
    list.splice(at + before, 0, key);
    placed.set(better, before + 1);
  }
  return list;
}

describe("weapon guides", () => {
  it("name real weapons the character can hold, once each, usable ones last", () => {
    assert.deepEqual(
      [...WEAPON_GUIDES.keys()].sort(),
      Object.keys(TYPES).sort(),
    );
    for (const [key, { sources, weapons }] of WEAPON_GUIDES) {
      assert.ok(Object.hasOwn(characterBases, key), key);
      assert.ok(sources.length > 0, key);
      assert.equal(new Set(weapons.map((w) => w.key)).size, weapons.length);
      for (const { key: name } of weapons) {
        const weapon = weaponByKey.get(name);
        assert.ok(weapon, `${key} ${name}`);
        assert.equal(weapon.weaponType, `WEAPON_${TYPES[key]}`, name);
        assert.ok(weapon.stars >= 3, name);
      }
      const flags = weapons.map((w) => !!w.fallback);
      assert.equal(flags[0], false, key);
      assert.deepEqual(flags, [...flags].sort(), key);
    }
  });

  it("keep the sims' order and put the rest behind their better neighbour", () => {
    const random = prng(50);
    const seen = { first: 0, between: 0, usable: 0, moved: 0 };
    for (let run = 0; run < 3000; run++) {
      const pool = Array.from({ length: 9 }, (_, i) => `W${i}`);
      const shuffled = () =>
        pool
          .map((key) => ({ key, at: random.int(1e6) }))
          .sort((a, b) => a.at - b.at)
          .map(({ key }) => key);
      const weapons = shuffled()
        .slice(0, random.int(6))
        .map((key) => ({ key, teams: random.int(9) }));
      const order = shuffled().slice(0, random.int(8));
      const good = random.int(order.length + 1);
      const guide_weapons = order.map((key, i): GuideWeapon =>
        i < good ? { key } : { key, fallback: true },
      );
      const builds = { weapons, guide_weapons };
      const all = recommendedWeapons(builds, noStars).map((w) => w.key);
      const less = order.slice(good);
      const simmed = all.filter((key) => !less.includes(key));
      if (simmed.length < all.length) seen.moved++;
      const { best, usable } = weaponPicks(builds, noStars);
      const at = JSON.stringify({ simmed, guide_weapons });

      assert.deepEqual(best, slowBest(simmed, guide_weapons), at);
      assert.deepEqual(
        best.filter((key) => simmed.includes(key)),
        simmed,
        at,
      );
      assert.deepEqual(usable, less, at);
      assert.equal(
        new Set([...best, ...usable]).size,
        new Set([...all, ...order]).size,
        at,
      );
      if (simmed.length === 0) assert.deepEqual(best, order.slice(0, good), at);
      if (usable.length > 0) seen.usable++;
      if (simmed.length > 0 && best.length > simmed.length)
        seen[best[0] === simmed[0] ? "between" : "first"]++;
    }
    for (const [name, n] of Object.entries(seen)) assert.ok(n > 200, name);
  });

  it("stay out of the simmed list", () => {
    const summaries = gradedSummaries({});
    for (const [key, { weapons }] of WEAPON_GUIDES) {
      const summary = summaries[key] ?? withWeaponGuide(key, emptySummary(key));
      assert.deepEqual(summary.weapons, [], key);
      assert.deepEqual(summary.guide_weapons, weapons, key);
      const simmed = {
        key,
        weapons: [{ key: "DullBlade", teams: 1 }],
      } as unknown as CharacterIndex;
      assert.equal(withWeaponGuide(key, simmed).weapons, simmed.weapons);
    }
    const other = { key: "Yelan" } as CharacterIndex;
    assert.equal(withWeaponGuide("Yelan", other), other);
    assert.equal(withWeaponGuide("Vesna", null), null);
  });

  // Kachina: gear advice only, nobody is told to level her.
  it("alone give a Builds page, but no audit row and no level advice", async (t) => {
    t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(null, { status: 404 }),
    );
    const graded = gradedSummaries({});
    const alone = [...WEAPON_GUIDES.keys()].filter(
      (k) => !TALENT_GUIDES.has(k),
    );
    assert.deepEqual(alone, ["Kachina"]);
    const promotes = [20, 40, 50, 60, 70, 80, 90].map(
      (unlockMaxLevel, promoteLevel) => ({
        promoteLevel,
        unlockMaxLevel,
        mora: 0,
        items: [],
      }),
    );
    for (const key of alone) {
      assert.equal(graded[key], undefined);
      const summary = await getCharacterSummary(key);
      assert.deepEqual(summary?.guide_weapons, WEAPON_GUIDES.get(key)!.weapons);
      const target = plannerTargetFromBuilds(summary, promotes);
      assert.deepEqual(target, plannerTargetFromBuilds(null, promotes));
      assert.deepEqual(target, {
        level: 70,
        ascension: 4,
        talents: { normal: 1, skill: 1, burst: 1 },
      });
    }
    assert.equal(await getCharacterSummary("Nobody"), null);
  });

  it("never grade Kachina in the audit, whatever her levels and artifacts", async () => {
    const guides = await loadArtifactGuides();
    const graded = gradedSummaries({});
    const random = prng(51);
    const mains = ["hp_", "atk_", "def_", "eleMas", "enerRech_", "critDMG_"];
    const sets = ["ArchaicPetra", "GoldenTroupe", "Berserker"];
    for (let run = 0; run < 300; run++) {
      const level = () => 1 + random.int(10);
      const owned = {
        name_id: "Kachina",
        name: "Kachina",
        isOwned: true,
        progress: {
          level: 20 + random.int(71),
          ascension: 6,
          constellation: 0,
          talents: { normal: level(), skill: level(), burst: level() },
          weapon: null,
        },
      } as unknown as CharacterOwned;
      const artifacts = INVENTORY_ARTIFACT_SLOTS.map((slotKey) => ({
        location: "Kachina",
        setKey: sets[random.int(sets.length)]!,
        slotKey,
        mainStatKey: mains[random.int(mains.length)]!,
        level: 20,
        rarity: 5,
        lock: false,
        substats: [],
      }));
      const rows = gradeAuditRoster({
        roster: [owned],
        weapons: [],
        artifacts,
        guides,
        summaryFor: (key) => graded[key] ?? null,
        summaryError: false,
        resolvers: {},
      });
      assert.equal(rows[0]!.grade.bucket, "ungraded");
      assert.equal(rows[0]!.artifacts, null);
      assert.deepEqual(buildNextRows(rows, new Map()), []);
    }
  });
});
