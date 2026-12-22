/**
 * Valid upgrades must add up step by step, and normalization must preserve
 * valid bounds and value. Cost tables are made up: the real catalog is served
 * from the CDN and isn't in the repo.
 *
 * Replay with FUZZ_SEED, sample with FUZZ_RUNS, count failures with FUZZ_COUNT=1.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type {
  CharacterUpgradeConfig as Config,
  WeaponUpgradeConfig,
  UpgradeCostResult as Cost,
  UpgradeCostsCatalog,
  UpgradeCostItem,
  CharacterUpgradeCosts,
  WeaponUpgradeCosts,
  UpgradeCurves,
} from "../types/upgrade-costs.ts";
import {
  diffCharacterUpgrade,
  diffWeaponUpgrade,
  gateCharacterConfig,
  gateWeaponConfig,
  orderCharacterConfigs,
  orderWeaponConfigs,
  expItemsNeeded,
  collapseCraftRanks,
} from "./upgrade-costs.ts";

const seeds = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from(
      { length: Number(process.env.FUZZ_RUNS ?? 1000) },
      (_, i) => i + 1,
    );
function fuzz(name: string, check: (rng: ReturnType<typeof prng>) => void) {
  it(name, () => {
    let failures = 0;
    for (const seed of seeds) {
      try {
        check(prng(seed));
      } catch (error) {
        if (!process.env.FUZZ_COUNT)
          throw new Error(`FUZZ_SEED=${seed} ${name}`, { cause: error });
        if (!failures++) console.error("first failure", seed, error);
      }
    }
    if (process.env.FUZZ_COUNT)
      console.log(name, failures, "failures in", seeds.length);
  });
}

let ascensionOnly = 0;
const caps = [20, 40, 50, 60, 70, 80, 90];
const talentCaps = [1, 1, 2, 4, 6, 8, 10];
const tracks = ["normal", "skill", "burst"] as const;
function tables(int: (n: number) => number) {
  const charge = () => ({
    mora: int(100000),
    items: Array.from({ length: int(4) }, () => ({
      id: 1 + int(8),
      count: 1 + int(20),
    })),
  });
  const promotes = () =>
    caps.map((unlockMaxLevel, promoteLevel) => ({
      unlockMaxLevel,
      promoteLevel,
      ...(promoteLevel ? charge() : { mora: 0, items: [] }),
    }));
  const track = (proudSkillGroupId: number) => ({
    proudSkillGroupId,
    levels: Array.from({ length: 9 }, (_, i) => ({
      level: i + 2,
      ...charge(),
    })),
  });
  const character: CharacterUpgradeCosts = {
    name: "Amber",
    game_id: 1,
    name_id: "Ambor",
    element: "Pyro",
    avatarPromoteId: 1,
    promotes: promotes(),
    talents: { normal: track(1), skill: track(2), burst: track(3) },
  };
  const weapon: WeaponUpgradeCosts = {
    id: 1,
    name: "Bow",
    icon: "",
    rankLevel: 1 + int(5),
    weaponPromoteId: 1,
    promotes: promotes(),
  };
  const curve = () => Array.from({ length: 91 }, () => 1 + int(50000));
  const curves: UpgradeCurves = {
    avatarLevelExp: curve(),
    weaponLevelExpByRarity: Object.fromEntries(
      [1, 2, 3, 4, 5].map((r) => [r, curve()]),
    ),
    avatarExpItems: [],
    weaponExpItems: [],
  };
  return { character, weapon, curves };
}
function zero(): Cost {
  return { mora: 0, exp: 0, materials: {} };
}
// Pay one bill per newly unlocked step, looking it up by its destination.
function walk(
  costs: CharacterUpgradeCosts | WeaponUpgradeCosts,
  curve: number[],
  start: Config,
  end: Config,
) {
  const total = zero();
  function pay(step: { mora: number; items: UpgradeCostItem[] }) {
    total.mora += step.mora;
    for (const { id, count } of step.items)
      total.materials[id] = (total.materials[id] ?? 0) + count;
  }
  for (let level = start.level; level < end.level; level++)
    total.exp += curve[level]!;
  for (let phase = start.ascension + 1; phase <= end.ascension; phase++)
    pay(costs.promotes.find((s) => s.promoteLevel === phase)!);
  if ("talents" in costs)
    for (const k of tracks) {
      for (let t = start.talents[k] + 1; t <= end.talents[k]; t++)
        pay(costs.talents[k].levels.find((s) => s.level === t)!);
    }
  return total;
}
function checkPlan(
  a: Config,
  b: Config,
  c: Config,
  diff: (x: Config, y: Config) => Cost,
  expected: (x: Config, y: Config) => Cost,
) {
  const ab = diff(a, b),
    bc = diff(b, c),
    ac = diff(a, c);
  assert.deepEqual(diff(a, a), zero());
  assert.deepEqual(diff(c, a), zero());
  for (const [x, y, result] of [
    [a, b, ab],
    [b, c, bc],
    [a, c, ac],
  ] as const)
    assert.deepEqual(result, expected(x, y));
  function split(first: number, second: number, total: number) {
    assert.ok(first >= 0 && second >= 0 && total >= first);
    assert.equal(total, first + second);
  }
  split(ab.exp, bc.exp, ac.exp);
  split(ab.mora, bc.mora, ac.mora);
  for (const id of Object.keys({
    ...ab.materials,
    ...bc.materials,
    ...ac.materials,
  }))
    split(ab.materials[id] ?? 0, bc.materials[id] ?? 0, ac.materials[id] ?? 0);
}
fuzz(
  "character and weapon plans add up, are monotone and match individual bills",
  ({ int }) => {
    const { character, weapon, curves } = tables(int);
    const phase = int(6);
    const promotionOnly = int(5) === 0;
    if (promotionOnly) ascensionOnly++;
    function next(prev?: Config): Config {
      const min = prev?.ascension ?? 0;
      const ascension = promotionOnly
        ? phase + Number(!!prev)
        : min + int(7 - min);
      const floor = Math.max(prev?.level ?? 1, caps[ascension - 1] ?? 1);
      const talent = (k: (typeof tracks)[number]) => {
        const low = prev?.talents[k] ?? 1;
        return promotionOnly ? 1 : low + int(talentCaps[ascension]! - low + 1);
      };
      return {
        ascension,
        level: promotionOnly
          ? caps[phase]!
          : floor + int(caps[ascension]! - floor + 1),
        talents: {
          normal: talent("normal"),
          skill: talent("skill"),
          burst: talent("burst"),
        },
      };
    }
    const a = next(),
      b = next(a),
      c = next(b);
    try {
      checkPlan(
        a,
        b,
        c,
        (x, y) => diffCharacterUpgrade(character, curves, x, y),
        (x, y) => walk(character, curves.avatarLevelExp, x, y),
      );
      checkPlan(
        a,
        b,
        c,
        (x, y) => diffWeaponUpgrade(weapon, curves, x, y),
        (x, y) =>
          walk(weapon, curves.weaponLevelExpByRarity[weapon.rankLevel]!, x, y),
      );
    } catch (cause) {
      throw new Error(JSON.stringify({ a, b, c, rarity: weapon.rankLevel }), {
        cause,
      });
    }
  },
);
function valid(
  cfg: WeaponUpgradeConfig | Config,
  start?: WeaponUpgradeConfig | Config,
) {
  const { level, ascension } = cfg;
  assert.ok(
    Number.isInteger(ascension) && ascension >= 0 && ascension < caps.length,
  );
  assert.ok(
    Number.isInteger(level) &&
      level >= (caps[ascension - 1] ?? 1) &&
      level <= caps[ascension]!,
  );
  if (start) assert.ok(level >= start.level && ascension >= start.ascension);
  if ("talents" in cfg)
    for (const k of tracks) {
      const t = cfg.talents[k];
      assert.ok(Number.isInteger(t) && t >= 1 && t <= talentCaps[ascension]!);
      if (start && "talents" in start) assert.ok(t >= start.talents[k]);
    }
}
fuzz(
  "every gate is stable and every ordered pair valid and forward",
  ({ int }) => {
    const promotes = caps.map((unlockMaxLevel, promoteLevel) => ({
      unlockMaxLevel,
      promoteLevel,
      mora: 0,
      items: [],
    }));
    const raw = () => ({
      level: int(130) - 20,
      ascension: int(12) - 2,
      talents: { normal: int(16) - 2, skill: int(16) - 2, burst: int(16) - 2 },
    });
    const a = raw(),
      b = raw();
    for (const preferAscension of [false, true])
      for (const preferLevel of [false, true]) {
        const opts = { preferLevel, preferAscension };
        try {
          const char = gateCharacterConfig(a, promotes, opts),
            weapon = gateWeaponConfig(a, promotes, opts);
          valid(char);
          valid(weapon);
          assert.deepEqual(gateCharacterConfig(char, promotes, opts), char);
          assert.deepEqual(gateWeaponConfig(weapon, promotes, opts), weapon);
          for (const preferTargetAscension of [false, true])
            for (const preferTargetLevel of [false, true]) {
              const order = {
                preferStartAscension: preferAscension,
                preferStartLevel: preferLevel,
                preferTargetAscension,
                preferTargetLevel,
              };
              for (const pair of [
                orderCharacterConfigs(a, b, promotes, order),
                orderWeaponConfigs(a, b, promotes, order),
              ]) {
                valid(pair.start);
                valid(pair.target, pair.start);
              }
            }
        } catch (cause) {
          throw new Error(JSON.stringify({ a, b, opts }), { cause });
        }
      }
  },
);
fuzz(
  "divisible EXP denominations cover demand with less than one smallest item spare",
  ({ int }) => {
    const unit = 1 + int(1000),
      mid = unit * (2 + int(9));
    const denominations = [
      [mid, unit, mid * (2 + int(9))],
      [5000, 1000, 20000],
      [2000, 400, 10000],
    ][int(3)]!;
    const items = denominations.map((exp, id) => ({
      id,
      exp,
    }));
    const needed = int(10) ? int(1000000) : 0;
    let supplied = 0;
    for (const { id, count } of expItemsNeeded(needed, items)) {
      assert.ok(Number.isInteger(count) && count > 0);
      supplied += items[id]!.exp * count;
    }
    assert.ok(
      supplied >= needed && supplied < needed + Math.min(...denominations),
      JSON.stringify({ needed, supplied, items }),
    );
  },
);
fuzz(
  "collapse conserves each chain at its lowest occupied rank and is stable",
  ({ int }) => {
    const catalog: UpgradeCostsCatalog = {
      characters: [],
      weapons: [],
      materials: {},
      curves: {
        avatarLevelExp: [],
        weaponLevelExpByRarity: {},
        avatarExpItems: [],
        weaponExpItems: [],
      },
    };
    const bag: Record<string, number> = { 99: 1 + int(9) };
    const expected = { ...bag };
    for (const base of [10, 20]) {
      const length = 3 + int(3);
      const first = int(length - 1);
      let value = 0;
      // Trade each high rank down one step before counting the next lower rank.
      for (let rank = length - 1; rank >= 0; rank--) {
        const id = base + rank;
        catalog.materials[id] = {
          id,
          name: String(id),
          icon: "",
          rankLevel: rank + 1,
          ...(rank < length - 1 ? { craftIntoId: id + 1 } : {}),
        };
        if (rank >= first && (rank === first || rank === length - 1 || int(2)))
          bag[id] = 1 + int(50);
        if (rank >= first) value = value * 3 + (bag[id] ?? 0);
      }
      expected[base + first] = value;
    }
    const result = collapseCraftRanks(bag, catalog);
    assert.deepEqual(result, expected);
    assert.deepEqual(collapseCraftRanks(result, catalog), expected);
  },
);

if (process.env.FUZZ_COUNT)
  it("reports plan coverage", () =>
    console.log({ ascensionOnly, chains: 2 * seeds.length }));
