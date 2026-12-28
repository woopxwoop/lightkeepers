import assert from "node:assert/strict";
import { prng } from "../testing/prng.ts";
import { describe, it, before } from "node:test";
import type { InventoryArtifact } from "../definitions.ts";
import {
  artifactSetByKey,
  characterBaseByKey,
  ensureBaseStatData,
  ensureEquipmentData,
  weaponByKey,
} from "./equipment-data.ts";
import type { CharacterBuild } from "../types/investment.ts";
import {
  ARTIFACT_MAIN_STAT_VALUE,
  SUBSTAT_ROLL_VALUE,
  artifactMainValue,
  clampSubstatRolls,
  computeBuildSheetStats,
  computeRosterSheetStats,
  formatSheetStat,
  goodInventoryStatToSheet,
  resolveCharacterBaseStats,
  resolveWeaponStats,
} from "./build-stats.ts";

// Base-stat tables are lazy; every suite below reads them.
before(async () => {
  await ensureBaseStatData();
});

function piece(
  partial: Pick<InventoryArtifact, "slotKey" | "mainStatKey"> &
    Partial<InventoryArtifact>,
): InventoryArtifact {
  return {
    setKey: "CrimsonWitchOfFlames",
    level: 20,
    rarity: 5,
    location: "HuTao",
    lock: false,
    substats: [],
    ...partial,
  };
}

describe("goodInventoryStatToSheet", () => {
  it("divides percent keys by 100", () => {
    assert.equal(goodInventoryStatToSheet("critRate_", 10.5), 0.105);
    assert.equal(goodInventoryStatToSheet("atk_", 46.6), 0.466);
  });

  it("leaves flat keys alone", () => {
    assert.equal(goodInventoryStatToSheet("eleMas", 187), 187);
    assert.equal(goodInventoryStatToSheet("hp", 4780), 4780);
  });
});

describe("computeRosterSheetStats", () => {
  before(async () => {
    await ensureEquipmentData();
  });

  it("returns null for unknown characters", () => {
    assert.equal(
      computeRosterSheetStats({ characterKey: "NotACharacter", pieces: [] }),
      null,
    );
  });

  it("applies L90 bases + Homa ATK/sub without artifacts", () => {
    const base = resolveCharacterBaseStats("HuTao", 90, 6);
    const homa = weaponByKey.get("StaffOfHoma");
    assert.ok(base);
    assert.ok(homa);

    const sheet = computeRosterSheetStats({
      characterKey: "HuTao",
      level: 90,
      ascension: 6,
      weaponKey: "StaffOfHoma",
      pieces: [],
    });
    assert.ok(sheet);

    assert.equal(sheet.hp, base.hp);
    assert.equal(sheet.atk, base.atk + homa.baseAtk);
    assert.equal(sheet.def, base.def);
    assert.equal(sheet.critRate, base.baseCritRate);
    assert.equal(
      sheet.critDMG,
      base.baseCritDMG + (base.ascension.critDMG_ ?? 0) + homa.subStat!.value,
    );
    assert.equal(sheet.enerRech, 1);
    assert.equal(sheet.eleMas, 0);
  });

  it("scales character bases from the AvatarCurve at roster level", () => {
    const l90 = resolveCharacterBaseStats("HuTao", 90, 6);
    const l70 = resolveCharacterBaseStats("HuTao", 70, 5);
    const homa = weaponByKey.get("StaffOfHoma");
    assert.ok(l90);
    assert.ok(l70);
    assert.ok(homa?.subStat);
    assert.ok(l70.hp < l90.hp);
    assert.ok(l70.atk < l90.atk);
    assert.ok(l70.def < l90.def);
    // A5 crit DMG secondary is below A6.
    assert.ok((l70.ascension.critDMG_ ?? 0) < (l90.ascension.critDMG_ ?? 0));

    const sheet70 = computeRosterSheetStats({
      characterKey: "HuTao",
      level: 70,
      ascension: 5,
      weaponKey: "StaffOfHoma",
      pieces: [],
    });
    assert.ok(sheet70);
    assert.equal(sheet70.hp, l70.hp);
    assert.equal(
      sheet70.critDMG,
      l70.baseCritDMG + (l70.ascension.critDMG_ ?? 0) + homa.subStat.value,
    );
  });

  it("adds flower/plume flats only when those pieces are equipped", () => {
    const bare = computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [],
    });
    const flowerOnly = computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [piece({ slotKey: "flower", mainStatKey: "hp" })],
    });
    assert.ok(bare);
    assert.ok(flowerOnly);
    assert.equal(flowerOnly.flatHp, bare.flatHp + 4780);
    assert.equal(flowerOnly.flatAtk, bare.flatAtk);
  });

  it("converts GOOD percent subs and uses L90 mains", () => {
    const sheet = computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [
        piece({
          slotKey: "flower",
          mainStatKey: "hp",
          substats: [{ key: "critRate_", value: 10 }],
        }),
        piece({
          slotKey: "circlet",
          mainStatKey: "critRate_",
          substats: [{ key: "eleMas", value: 23 }],
        }),
        piece({
          slotKey: "goblet",
          mainStatKey: "pyro_dmg_",
        }),
      ],
    });
    assert.ok(sheet);

    const base = resolveCharacterBaseStats("HuTao", 90, 6)!;
    const homa = weaponByKey.get("StaffOfHoma")!;
    assert.equal(sheet.flatHp, 4780);
    assert.ok(
      Math.abs(sheet.critRate - (base.baseCritRate + 0.311 + 0.1)) < 1e-9,
    );
    assert.equal(sheet.eleMas, 23);
    assert.equal(sheet.dmgBonus.pyro_dmg_, 0.466 + 0.15);
    assert.equal(sheet.hp, base.hp + 4780);
    assert.equal(sheet.atk, base.atk + homa.baseAtk);
  });

  it("scales weapon ATK/sub from WeaponCurve at inventory level", () => {
    const l90 = resolveWeaponStats("StaffOfHoma", 90, 6);
    const l70 = resolveWeaponStats("StaffOfHoma", 70, 5);
    const baked = weaponByKey.get("StaffOfHoma");
    assert.ok(l90);
    assert.ok(l70);
    assert.ok(baked);
    assert.ok(Math.abs(l90.baseAtk - baked.baseAtk) < 0.15);
    assert.ok(l70.baseAtk < l90.baseAtk);
    assert.ok((l70.subStat?.value ?? 0) < (l90.subStat?.value ?? 0));

    const sheet70 = computeRosterSheetStats({
      characterKey: "HuTao",
      level: 70,
      ascension: 5,
      weaponKey: "StaffOfHoma",
      weaponLevel: 70,
      weaponAscension: 5,
      pieces: [],
    });
    assert.ok(sheet70);
    const char70 = resolveCharacterBaseStats("HuTao", 70, 5)!;
    assert.ok(Math.abs(sheet70.atk - (char70.atk + l70.baseAtk)) < 1e-6);
  });

  it("uses ReliquaryLevel mains for piece rarity/level", () => {
    const low = computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [
        piece({
          slotKey: "flower",
          mainStatKey: "hp",
          rarity: 4,
          level: 16,
        }),
      ],
    });
    const maxed = computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [
        piece({ slotKey: "flower", mainStatKey: "hp", rarity: 5, level: 20 }),
      ],
    });
    assert.ok(low);
    assert.ok(maxed);
    assert.equal(maxed.flatHp, 4780);
    assert.ok(low.flatHp < maxed.flatHp);
    assert.equal(low.flatHp, artifactMainValue("hp", 4, 16));
  });

  it("computeBuildSheetStats bakes flower/plume, mains, and clamped subs", () => {
    const base = characterBaseByKey.get("HuTao");
    const homa = weaponByKey.get("StaffOfHoma");
    assert.ok(base);
    assert.ok(homa);

    const build: CharacterBuild = {
      key: "HuTao",
      cons: 0,
      level: 90,
      talents: { auto: 9, skill: 9, burst: 9 },
      weapon: { key: "StaffOfHoma", refinement: 1, level: 90 },
      set: { key: "CrimsonWitchOfFlames", count: 4 },
      main_stats: {
        sands: "hp_",
        goblet: "pyro_dmg_",
        circlet: "critRate_",
      },
      // 20 CR rolls clamp to 12 (4 eligible pieces × 3).
      substat_rolls: { critRate_: 20, critDMG_: 4, eleMas: 2 },
    };

    const sheet = computeBuildSheetStats(build);
    assert.ok(sheet);

    const clamped = clampSubstatRolls(build.substat_rolls, build.main_stats);
    assert.equal(clamped.critRate_, 12);
    assert.equal(clamped.critDMG_, 4);
    assert.equal(clamped.eleMas, 2);

    assert.equal(sheet.flatHp, 4780);
    assert.equal(sheet.flatAtk, 311);
    assert.equal(sheet.hpPct, ARTIFACT_MAIN_STAT_VALUE.hp_);
    assert.equal(
      sheet.dmgBonus.pyro_dmg_,
      ARTIFACT_MAIN_STAT_VALUE.pyro_dmg_! + 0.15,
    );
    assert.ok(
      Math.abs(
        sheet.critRate -
          (base.baseCritRate +
            ARTIFACT_MAIN_STAT_VALUE.critRate_! +
            SUBSTAT_ROLL_VALUE.critRate_! * 12),
      ) < 1e-9,
    );
    assert.ok(
      Math.abs(
        sheet.critDMG -
          (base.baseCritDMG +
            (base.ascension.critDMG_ ?? 0) +
            homa.subStat!.value +
            SUBSTAT_ROLL_VALUE.critDMG_! * 4),
      ) < 1e-9,
    );
    assert.ok(Math.abs(sheet.eleMas - SUBSTAT_ROLL_VALUE.eleMas! * 2) < 1e-9);
    assert.equal(sheet.hp, base.hp * (1 + sheet.hpPct) + sheet.flatHp);
    assert.equal(
      sheet.atk,
      (base.atk + homa.baseAtk) * (1 + sheet.atkPct) + sheet.flatAtk,
    );
  });
});

// Game set IDs, checked against the two-piece EquipAffix addProps.
// A new set (even a lower-rarity one) needs a decision here.
it("accounts for every set and applies only unconditional sheet stats", async () => {
  await ensureEquipmentData();
  const groups: [number[], string, number][] = [
    [
      [
        10001, 10002, 15001, 15019, 15023, 15024, 15034, 15035, 15036, 15044,
        15046, 15047, 15048, 15049,
      ],
      "atkPct",
      0.18,
    ],
    [[10003, 15021], "defPct", 0.3],
    [[10005], "critRate", 0.12],
    [[10007, 15003, 15026, 15028, 15041, 15043], "eleMas", 80],
    [[10009, 10012, 15020, 15042, 15045, 15050], "enerRech", 0.2],
    [[10010], "flatHp", 1000],
    [[10011], "flatDef", 100],
    [[14001, 15004, 15040], "cryo_dmg_", 0.15],
    [[14004, 15022, 15033], "heal", 0.15],
    [[15002, 15027], "anemo_dmg_", 0.15],
    [[15005], "electro_dmg_", 0.15],
    [[15006], "pyro_dmg_", 0.15],
    [[15008, 15018], "physical_dmg_", 0.25],
    [[15014], "geo_dmg_", 0.15],
    [[15016, 15029], "hydro_dmg_", 0.15],
    [[15017, 15030], "hpPct", 0.2],
    [[15025], "dendro_dmg_", 0.15],
    // Resistance, incoming healing and shield strength have no sheet rows.
    [[10004, 10013, 14002, 14003, 15015], "none", 0],
    // Attack types, triggers, conditional effects and one-piece crowns.
    [
      [
        10006, 10008, 15007, 15009, 15010, 15011, 15012, 15013, 15031, 15032,
        15037, 15038, 15039,
      ],
      "none",
      0,
    ],
  ];
  assert.deepEqual(
    groups.flatMap(([ids]) => ids).sort(),
    [...artifactSetByKey.values()].map((s) => s.id).sort(),
  );
  const sheet = (key: string) =>
    computeRosterSheetStats({
      characterKey: "HuTao",
      weaponKey: "StaffOfHoma",
      pieces: [
        piece({ slotKey: "flower", mainStatKey: "hp", setKey: key }),
        piece({ slotKey: "plume", mainStatKey: "atk", setKey: key }),
      ],
    })!;
  const base = sheet("Unknown");
  for (const [key, set] of artifactSetByKey) {
    const [, stat, value] = groups.find(([ids]) => ids.includes(set.id))!;
    const expected = structuredClone(base);
    if (stat.endsWith("_dmg_")) expected.dmgBonus[stat] = value;
    else if (stat !== "none") {
      const field = stat as Exclude<keyof typeof expected, "dmgBonus">;
      expected[field] += value;
    }
    expected.hp = base.hpBase * (1 + expected.hpPct) + expected.flatHp;
    expected.atk = base.atkBase * (1 + expected.atkPct) + expected.flatAtk;
    expected.def = base.defBase * (1 + expected.defPct) + expected.flatDef;
    assert.deepEqual(sheet(key), expected, set.name);
  }
});

it("counts each active two-piece ER bonus once, including mixed rarities and split sets on both sheets", async () => {
  await ensureEquipmentData();
  const keys = [
    "TheExile",
    "Scholar",
    "EmblemOfSeveredFate",
    "SilkenMoonsSerenade",
    "CelestialGift",
    "EmpyreanSojourn",
  ];
  for (const key of keys) assert.ok(artifactSetByKey.has(key), key);
  const r = prng(8736);
  const slots = ["flower", "plume", "sands", "goblet", "circlet"] as const;
  for (let i = 0; i < 350; i++) {
    const first = keys[i % keys.length]!;
    const second = i % 2 ? "Scholar" : "GoldenTroupe";
    const n = r.int(6);
    const worn = slots.map((slotKey, j) =>
      piece({
        slotKey,
        setKey: j < n ? first : second,
        mainStatKey: ["hp", "atk", "hp_", "pyro_dmg_", "critRate_"][j]!,
        rarity: 3 + r.int(2),
        level: 0,
      }),
    );
    const expected =
      keys.filter((key) => worn.filter((p) => p.setKey === key).length >= 2)
        .length * 0.2;
    const roster = (pieces: InventoryArtifact[]) =>
      computeRosterSheetStats({ characterKey: "HuTao", pieces })!;
    const base = roster(worn.map((p) => ({ ...p, setKey: "GoldenTroupe" })));
    const result = roster(worn);
    assert.ok(
      Math.abs(result.enerRech - base.enerRech - expected) < 1e-9,
      first + " " + n,
    );
    assert.deepEqual({ ...result, enerRech: base.enerRech }, base);
    const build: CharacterBuild = {
      key: "HuTao",
      cons: 0,
      level: 90,
      talents: { auto: 9, skill: 9, burst: 9 },
      weapon: { key: "StaffOfHoma", level: 90, refinement: 1 },
      main_stats: { sands: "hp_", goblet: "pyro_dmg_", circlet: "critRate_" },
      set: { key: first, count: n },
      set2: second,
      set2_count: 5 - n,
    };
    assert.equal(computeBuildSheetStats(build)?.enerRech, result.enerRech);
  }
});

describe("formatSheetStat", () => {
  it("formats flats and percents", () => {
    assert.match(formatSheetStat("hp", 20332.3), /20.?332/);
    assert.equal(formatSheetStat("critRate", 0.461), "46.1%");
    assert.equal(formatSheetStat("pyro_dmg_", 0.466), "46.6%");
  });
});
