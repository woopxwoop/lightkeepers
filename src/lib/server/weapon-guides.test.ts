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
  ensureEquipmentData,
  weaponByKey,
} from "../equipment/equipment-data.ts";
import { prng } from "../testing/prng.ts";
import type { CharacterIndex, GuideWeapon } from "../types/investment.ts";
import { gradedSummaries } from "./character-summary.ts";
import { WEAPON_GUIDES, withWeaponGuide } from "./weapon-guides.ts";

await ensureEquipmentData();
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
      const summary = summaries[key]!;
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
});
