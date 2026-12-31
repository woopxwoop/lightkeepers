import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { gearGoals } from "./gear-goals.ts";
import {
  ensureBaseStatData,
  ensureEquipmentData,
} from "../equipment/equipment-data.ts";
import {
  artifactChips,
  auditArtifacts,
  gradeForRolls,
  pieceRolls,
  pieceMax,
  rollCutoffs,
  substatWeights,
  worthFixingLevel,
} from "./artifact-audit.ts";
import { rosterBuildViewFromOwned } from "./roster-build-card.ts";
import type {
  CharacterOwned,
  InventoryArtifact,
  InventorySubstat,
} from "../definitions.ts";
import type { CharacterIndex } from "../types/investment.ts";

const char = {
  name_id: "Mavuika",
  name: "Mavuika",
  element: "Pyro",
  rarity: 5,
  weapon_type: "WEAPON_CLAYMORE",
  isOwned: true,
  progress: {
    level: 90,
    ascension: 6,
    constellation: 0,
    talents: { normal: 9, skill: 9, burst: 9 },
    weapon: { key: "TidalShadow", level: 90, ascension: 6, refinement: 5 },
  },
} as CharacterOwned;

const sub = (key: string, value: number): InventorySubstat => ({ key, value });

function piece(
  slotKey: InventoryArtifact["slotKey"],
  mainStatKey: string,
  substats: InventorySubstat[],
  setKey = "ObsidianCodex",
): InventoryArtifact {
  return {
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: "Mavuika",
    lock: false,
    substats,
  };
}

/** Two crit rolls per piece: 10 relevant rolls on a crit-only character. */
const crit2 = [sub("critRate_", 3.3), sub("critDMG_", 6.6), sub("def", 20)];

function artifacts(subs = crit2, sands = "atk_"): InventoryArtifact[] {
  return [
    piece("flower", "hp", subs),
    piece("plume", "atk", subs),
    piece("sands", sands, subs),
    piece("goblet", "pyro_dmg_", subs),
    piece("circlet", "critDMG_", subs),
  ];
}

const builds = {
  key: "Mavuika",
  weapons: [],
  sets: [{ key: "ObsidianCodex", count: 4, teams: 10 }],
  main_stats: {
    sands: [
      { key: "atk_", teams: 5 },
      { key: "eleMas", teams: 3 },
    ],
    goblet: [{ key: "pyro_dmg_", teams: 8 }],
    circlet: [
      { key: "critDMG_", teams: 8 },
      { key: "critRate_", teams: 2 },
    ],
  },
  stat_recommendations: {
    mode: "delta",
    delta_stats: [
      { key: "critRate_", mean_delta: 5, teams_positive: 8 },
      { key: "critDMG_", mean_delta: 5, teams_positive: 8 },
    ],
    enerRech_if_burst: false,
    critRate_if_fav: false,
    teams: 8,
    burst_teams: 0,
    fav_teams: 0,
  },
  artifact_importance: {
    teams: 8,
    mean_pct_gain: 10,
    median_pct_gain: 10,
    min_pct_gain: 2,
    max_pct_gain: 15,
    tier: "high",
  },
} as unknown as CharacterIndex;

const view = (arts: InventoryArtifact[], c: CharacterOwned = char) =>
  rosterBuildViewFromOwned(c, [], arts);

describe("roll cut-offs", () => {
  /** Kuki: the optimiser maxes EM (15) and spills into CRIT Rate (10) and ER (5). */
  const kuki = {
    ...builds,
    main_stats: {
      sands: [{ key: "eleMas", teams: 1 }],
      goblet: [{ key: "eleMas", teams: 1 }],
      circlet: [{ key: "eleMas", teams: 1 }],
    },
    stat_recommendations: {
      ...builds.stat_recommendations,
      delta_stats: [
        { key: "eleMas", mean_delta: 5, teams_positive: 1 },
        { key: "critRate_", mean_delta: 2, teams_positive: 1 },
        { key: "enerRech_", mean_delta: 1, teams_positive: 1 },
      ],
    },
    high_substat_rolls_liquid: {
      teams: 1,
      configs: 1,
      mean: { eleMas: 15, critRate_: 10, enerRech_: 5 },
      ranked: [
        { key: "eleMas", mean: 15 },
        { key: "critRate_", mean: 10 },
        { key: "enerRech_", mean: 5 },
      ],
    },
  } as unknown as CharacterIndex;

  it("counts every recommended stat fully", () => {
    assert.deepEqual(substatWeights(kuki), {
      eleMas: 1,
      critRate_: 1,
      enerRech_: 1,
    });
  });

  it("caps a piece at its best four lines plus five upgrades, never its main", () => {
    const w = substatWeights(kuki);
    assert.equal(pieceMax(w, "hp"), 8); // EM, CRIT, ER + 5 upgrades
    assert.equal(pieceMax(w, "eleMas"), 7); // no EM line on an EM piece
  });

  it("sets cut-offs as fractions of the character's maximum", () => {
    // Kuki: 8 + 8 + 3 × 7 = 37.
    assert.deepEqual(rollCutoffs(37), { fair: 20.4, good: 25.9, great: 29.6 });
  });

  it("grades and levels at the boundaries", () => {
    const c = rollCutoffs(37);
    assert.equal(gradeForRolls(20.3, c), "poor");
    assert.equal(gradeForRolls(20.4, c), "fair");
    assert.equal(gradeForRolls(29.6, c), "great");
    assert.equal(worthFixingLevel(0.9), "low");
    assert.equal(worthFixingLevel(1), "medium");
    assert.equal(worthFixingLevel(3), "high");
  });

  it("counts only relevant substats, by average roll", () => {
    const r = pieceRolls(
      piece("flower", "hp", [
        sub("critRate_", 6.6),
        sub("hp_", 10),
        sub("eleMas", 39.6),
      ]),
      { critRate_: 1, eleMas: 1 },
    );
    assert.equal(r.rolls, 4);
    assert.deepEqual(r.rollsByKey, { critRate_: 2, eleMas: 2 });
  });
});

describe("auditArtifacts", () => {
  it("is null without equipped artifacts or Builds data", () => {
    assert.equal(auditArtifacts({ view: view([]), builds }), null);
    assert.equal(
      auditArtifacts({ view: view(artifacts()), builds: null }),
      null,
    );
  });

  it("grades rolls and scales worth fixing by artifact importance", () => {
    const audit = auditArtifacts({ view: view(artifacts()), builds })!;
    assert.equal(audit.rolls!.rolls, 10);
    assert.equal(audit.rolls!.grade, "poor");
    // CRIT, the ATK% / EM mains and flat ATK, each counting 1. Max 45 → Great 36.
    // (1 - 10/36) × 10% ≈ 7.2% → high.
    assert.equal(audit.rolls!.max, 45);
    assert.ok(Math.abs(audit.rolls!.missingPct - 7.222) < 0.01);
    assert.equal(audit.rolls!.worthFixing, "high");
    assert.equal(audit.needsAttention, true);
  });

  it("leaves well-rolled sets alone", () => {
    const rich = [sub("critRate_", 13.2), sub("critDMG_", 26.4)];
    const audit = auditArtifacts({ view: view(artifacts(rich)), builds })!;
    assert.equal(audit.rolls!.grade, "great");
    assert.equal(audit.needsAttention, false);
    assert.equal(audit.weakPieces, 0);
  });

  it("marks weak pieces with leniency for sands, goblet and circlet", () => {
    // 55% of each piece's max (9 each with flat ATK useful): 4.95.
    // 4 rolls: flower/plume weak, sands/goblet/circlet saved by their +2 leeway.
    const four = [sub("critRate_", 3.3), sub("critDMG_", 6.6 * 3)];
    const audit = auditArtifacts({ view: view(artifacts(four)), builds })!;
    const weak = audit.pieces.filter((p) => p.weak).map((p) => p.slot);
    assert.deepEqual(weak, ["flower", "plume"]);
    assert.equal(audit.weakPieces, 2);
  });

  it("flags a wrong set and a wrong main stat", () => {
    const arts = artifacts(crit2, "hp_").map((p) => ({
      ...p,
      setKey: "Gladiator",
    }));
    const audit = auditArtifacts({ view: view(arts), builds })!;
    assert.equal(audit.set.ok, false);
    assert.deepEqual(
      audit.mains.map((m) => m.slot),
      ["sands"],
    );
    assert.equal(audit.needsAttention, true);
  });

  it("counts recommended main stats as useful substats", () => {
    // ATK% is a recommended sands main with no optimiser rolls: ATK% rolls still count.
    const audit = auditArtifacts({
      view: view(artifacts([sub("atk_", 10), sub("def", 20)])),
      builds,
    })!;
    assert.ok(audit.rolls!.relevantKeys.includes("atk_"));
    assert.equal(audit.rolls!.rolls, 10);
  });

  it("counts flat ATK / HP / DEF when the % version is useful", () => {
    // ATK% is a recommended sands main, so flat ATK rolls count; flat DEF doesn't.
    const audit = auditArtifacts({
      view: view(artifacts([sub("atk", 33), sub("def", 39.4)])),
      builds,
    })!;
    assert.ok(audit.rolls!.relevantKeys.includes("atk"));
    assert.ok(!audit.rolls!.relevantKeys.includes("def"));
    // 33 flat ATK ≈ 2 rolls on each of the five fixture pieces.
    assert.equal(audit.rolls!.rolls, 10);
  });

  it("accepts either crit circlet when one is recommended", () => {
    const critRateOnly = {
      ...builds,
      main_stats: {
        ...builds.main_stats,
        circlet: [{ key: "critRate_", teams: 8 }],
      },
    } as CharacterIndex;
    // Fixture circlets are CRIT DMG.
    const audit = auditArtifacts({
      view: view(artifacts()),
      builds: critRateOnly,
    })!;
    assert.deepEqual(audit.mains, []);
    const healer = {
      ...builds,
      main_stats: {
        ...builds.main_stats,
        circlet: [{ key: "heal_", teams: 8 }],
      },
    } as CharacterIndex;
    assert.deepEqual(
      auditArtifacts({ view: view(artifacts()), builds: healer })!.mains.map(
        (m) => m.slot,
      ),
      ["circlet"],
    );
  });

  it("doesn't fault CRIT Rate on a set that grants CRIT Rate", () => {
    const critDmgOnly = {
      ...builds,
      sets: [{ key: "MarechausseeHunter", count: 4, teams: 8 }],
      main_stats: {
        ...builds.main_stats,
        circlet: [{ key: "critDMG_", teams: 8 }],
      },
      build_examples: [
        {
          weapon: { key: "X" },
          set: { key: "MarechausseeHunter", count: 4 },
          main_stats: { circlet: "critDMG_" },
        },
      ],
    } as unknown as CharacterIndex;
    const critRate = artifacts().map((piece) => ({
      ...piece,
      setKey: "MarechausseeHunter",
      ...(piece.slotKey === "circlet" ? { mainStatKey: "critRate_" } : {}),
    }));
    const audit = auditArtifacts({
      view: view(critRate as ReturnType<typeof artifacts>),
      builds: critDmgOnly,
    })!;
    assert.deepEqual(audit.mains, []);
  });

  it("wants the CRIT Rate circlet kept on a Favonius weapon", () => {
    const critRateOnly = {
      ...builds,
      main_stats: {
        ...builds.main_stats,
        circlet: [{ key: "critRate_", teams: 8 }],
      },
    } as CharacterIndex;
    const onFavonius = {
      ...view(artifacts()),
      weapon: { key: "FavoniusSword" },
    } as ReturnType<typeof view>;
    const audit = auditArtifacts({ view: onFavonius, builds: critRateOnly })!;
    assert.deepEqual(
      audit.mains.map((m) => m.slot),
      ["circlet"],
    );
  });

  it("grades modest characters quietly, never flagging rolls", () => {
    const modest = {
      ...builds,
      artifact_importance: {
        ...builds.artifact_importance!,
        mean_pct_gain: 2.6,
        tier: "modest",
      },
    } as CharacterIndex;
    const audit = auditArtifacts({ view: view(artifacts()), builds: modest })!;
    assert.equal(audit.rolls!.grade, "poor", "still graded");
    assert.equal(audit.rolls!.worthFixing, "low", "but never flagged");
    assert.equal(audit.needsAttention, false);
    assert.equal(artifactChips(audit)[0]!.tone, "ok");
  });

  it("still checks characters the sims never measured", () => {
    const unmeasured = {
      ...builds,
      stat_recommendations: {
        ...builds.stat_recommendations!,
        mode: "checklist",
        teams: 0,
      },
    } as CharacterIndex;
    const audit = auditArtifacts({
      view: view(artifacts(crit2, "hp_")),
      builds: unmeasured,
    })!;
    assert.ok(audit.rolls, "rolls are graded");
    assert.ok(audit.mains.length > 0, "wrong main stats are reported");
  });

  it("keeps checklist mains and rolls advisory", () => {
    const support = {
      ...builds,
      stat_recommendations: {
        ...builds.stat_recommendations!,
        mode: "checklist",
      },
    } as CharacterIndex;
    const audit = auditArtifacts({
      view: view(artifacts(crit2, "hp_")),
      builds: support,
    })!;
    assert.equal(audit.rolls?.flaggable, false);
    assert.deepEqual(
      audit.mains.map((m) => m.slot),
      ["sands"],
    );
    assert.equal(audit.mainsMild, true);
    assert.equal(audit.needsAttention, false);
  });

  it("checks ER only when teams run more than baseline ER", () => {
    const withEr = (erRolls: number) =>
      ({
        ...builds,
        stat_recommendations: {
          ...builds.stat_recommendations!,
          enerRech_if_burst: true,
          burst_teams: 5,
        },
        build_examples: [
          {
            substat_rolls: { enerRech_: erRolls },
            main_stats: { sands: "enerRech_" },
            weapon: { key: "X" },
          },
        ],
      }) as unknown as CharacterIndex;
    // Baseline example (2 rolls, no ER sands) → no check.
    const baseline = {
      ...withEr(2),
      build_examples: [
        {
          substat_rolls: { enerRech_: 2 },
          main_stats: {},
          weapon: { key: "X" },
        },
      ],
    } as unknown as CharacterIndex;
    assert.equal(
      auditArtifacts({ view: view(artifacts()), builds: baseline })!.er,
      null,
    );
    // Team runs ER sands + 4 rolls ≈ 74%; we have none → fail.
    const audit = auditArtifacts({
      view: view(artifacts()),
      builds: withEr(4),
    })!;
    assert.equal(audit.er!.ok, false);
    assert.equal(audit.needsAttention, true);
    // One simulated team isn't enough to call ER a need.
    const thin = {
      ...withEr(4),
      stat_recommendations: {
        ...withEr(4).stat_recommendations!,
        burst_teams: 1,
      },
    } as CharacterIndex;
    assert.equal(
      auditArtifacts({ view: view(artifacts()), builds: thin })!.er,
      null,
    );
  });

  it("credits a main stat at the piece's own level and rarity", async () => {
    await ensureBaseStatData();
    const needsEr = {
      ...builds,
      stat_recommendations: {
        ...builds.stat_recommendations!,
        enerRech_if_burst: true,
        burst_teams: 5,
      },
      build_examples: [
        {
          substat_rolls: { enerRech_: 0 },
          main_stats: { sands: "enerRech_" },
          weapon: { key: "X" },
        },
      ],
    } as unknown as CharacterIndex;
    const erFor = (change: Partial<InventoryArtifact>) => {
      const arts = artifacts(crit2, "enerRech_").map((a) =>
        a.slotKey === "sands" ? { ...a, ...change } : a,
      );
      return auditArtifacts({ view: view(arts), builds: needsEr })!.er!;
    };
    assert.equal(erFor({}).ok, true);
    assert.match(erFor({}).detail, /^ER from artifacts 52%/);
    assert.equal(erFor({ level: 0 }).ok, false);
    assert.equal(erFor({ rarity: 4, level: 16 }).ok, false);
  });

  describe("Favonius CRIT Rate", () => {
    before(async () => {
      await Promise.all([ensureBaseStatData(), ensureEquipmentData()]);
    });
    const fav = {
      ...builds,
      stat_recommendations: {
        ...builds.stat_recommendations!,
        critRate_if_fav: true,
        fav_teams: 5,
      },
      build_examples: [
        {
          substat_rolls: { critRate_: 10 },
          main_stats: { circlet: "critRate_" },
          weapon: { key: "FavoniusGreatsword" },
        },
      ],
    } as unknown as CharacterIndex;
    const onFav = {
      ...char,
      progress: {
        ...char.progress!,
        weapon: {
          key: "FavoniusGreatsword",
          level: 90,
          ascension: 6,
          refinement: 5,
        },
      },
    } as CharacterOwned;
    const check = (rate: number, key = "Mavuika", set = "ObsidianCodex") => {
      const arts = artifacts([]);
      arts[0]!.substats = [sub("critRate_", rate)];
      arts[0]!.setKey = arts[1]!.setKey = set;
      return auditArtifacts({
        view: view(arts, onFav),
        builds: { ...fav, key },
      })!;
    };
    it("requires Favonius, enough recommending teams and a Favonius example", () => {
      assert.equal(
        auditArtifacts({ view: view(artifacts()), builds: fav })!.crit,
        null,
      );
      for (const rec of [{ fav_teams: 2 }, { critRate_if_fav: false }]) {
        assert.equal(
          auditArtifacts({
            view: view(artifacts(), onFav),
            builds: {
              ...fav,
              stat_recommendations: { ...fav.stat_recommendations!, ...rec },
            },
          })!.crit,
          null,
        );
      }
      // With the 5% base these total 39.9% and 40%.
      assert.equal(check(34.9).crit!.ok, false);
      assert.equal(check(35).crit!.ok, true);
      assert.equal(
        auditArtifacts({
          view: view(artifacts(), onFav),
          builds: { ...fav, build_examples: [] },
        })!.crit,
        null,
      );
    });
    it("counts ascension, permanent set bonuses and circlets", () => {
      assert.equal(check(16, "Diluc").crit!.ok, true);
      assert.equal(check(23, "Mavuika", "Berserker").crit!.ok, true);
      const circlet = artifacts([]);
      circlet[4]!.mainStatKey = "critRate_";
      circlet[0]!.substats = [sub("critRate_", 3.9)];
      assert.equal(
        auditArtifacts({ view: view(circlet, onFav), builds: fav })!.crit!.ok,
        true,
      );
    });
    it("skips incomplete sheets", () => {
      assert.equal(check(0, "Unknown").crit, null);
      assert.equal(check(0, "Mavuika", "Unknown").crit, null);
      assert.equal(check(NaN).crit, null);
      assert.equal(
        auditArtifacts({
          view: view(artifacts(), onFav),
          builds: fav,
          levelsKnown: false,
        })!.crit,
        null,
      );
    });
    it("compares the unrounded total and never displays a failed 40%", () => {
      const close = check(34.99);
      assert.match(close.crit!.detail, /39.9%.*40%/);
      const tile = gearGoals(fav, close).find(
        (g) => g.kind === "stat" && g.statKey === "critRate_",
      );
      assert.ok(tile?.kind === "stat" && tile.total);
      assert.equal(tile.current, 39.9);
      const random = prng(401);
      for (let i = 0; i < 100; i++) {
        const hundredths = random.int(5001);
        assert.equal(
          check(hundredths / 100).crit!.ok,
          500 + hundredths >= 4000,
        );
      }
      // The same total split over many substats must not fail on float error.
      for (let i = 0; i < 200; i++) {
        const arts = artifacts([]);
        let left = 350;
        for (const piece of arts.slice(1)) {
          const tenths = random.int(Math.min(left, 120) + 1);
          piece!.substats = [sub("critRate_", tenths / 10)];
          left -= tenths;
        }
        arts[0]!.substats = [sub("critRate_", left / 10)];
        const { crit } = auditArtifacts({
          view: view(arts, onFav),
          builds: fav,
        })!;
        assert.equal(crit!.ok, true);
        assert.equal(crit!.have, 40);
      }
    });
    it("lists even a checklist character below the aim", () => {
      // Artifacts barely affect the damage, but the weapon still needs CRIT.
      const modest = {
        ...fav,
        stat_recommendations: {
          ...fav.stat_recommendations!,
          mode: "checklist",
        },
      } as CharacterIndex;
      const flagged = (critRolls: number) => {
        const subs = [{ key: "critRate_", value: critRolls * 3.3 }];
        const result = auditArtifacts({
          view: view(artifacts(subs, "hp_"), onFav),
          builds: modest,
        })!;
        return [
          result.needsAttention,
          artifactChips(result)
            .filter((chip) => chip.tone !== "ok")
            .map((chip) => chip.text),
        ];
      };
      assert.deepEqual(flagged(0), [true, ["CRIT 5 → 40%"]]);
      // The wrong sands stays a note.
      assert.deepEqual(flagged(5), [false, []]);
    });
  });
});

describe("artifactChips", () => {
  it("lists only problems, with the weak-piece count", () => {
    const arts = artifacts(crit2, "hp_").map((p) => ({
      ...p,
      setKey: "Gladiator",
    }));
    const chips = artifactChips(auditArtifacts({ view: view(arts), builds }));
    assert.deepEqual(
      chips.map((c) => c.text),
      ["✗ Set", "! Sands", "Artifacts · 5 pieces"],
    );
    assert.equal(chips[2]!.tone, "strong");
    assert.deepEqual(artifactChips(null), []);
    const rich = [sub("critRate_", 13.2), sub("critDMG_", 26.4)];
    const fine = artifactChips(
      auditArtifacts({ view: view(artifacts(rich)), builds }),
    );
    assert.deepEqual(
      fine.map((c) => [c.text, c.tone]),
      [["Artifacts · Great", "ok"]],
    );
  });
});
