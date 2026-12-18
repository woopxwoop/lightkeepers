import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adviceStepIconSrc,
  compareGradeRows,
  equippedApprovedSets,
  formatAdviceStep,
  gradeOwnedBuild,
  isBuildComplete,
  mainsAxisOk,
  progressAxisOk,
  setAxisOk,
  weaponAxisOk,
} from "./account-build-grade.ts";
import { rosterBuildViewFromOwned } from "./roster-build-card.ts";
import type {
  CharacterOwned,
  InventoryArtifact,
  InventoryWeapon,
} from "../definitions.ts";
import type { CharacterIndex } from "../types/investment.ts";

const baseChar = {
  name_id: "Hutao",
  name: "Hu Tao",
  element: "Pyro",
  rarity: 5,
  weapon_type: "WEAPON_POLE",
  isOwned: true,
  progress: {
    level: 90,
    ascension: 6,
    constellation: 1,
    talents: { normal: 6, skill: 10, burst: 10 },
    weapon: {
      key: "StaffOfHoma",
      level: 90,
      ascension: 6,
      refinement: 1,
    },
  },
} as CharacterOwned;

function piece(
  slotKey: InventoryArtifact["slotKey"],
  setKey: string,
  mainStatKey: string,
): InventoryArtifact {
  return {
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: "HuTao",
    lock: false,
    substats: [],
  };
}

const fullArtifacts: InventoryArtifact[] = [
  piece("flower", "CrimsonWitchOfFlames", "hp"),
  piece("plume", "CrimsonWitchOfFlames", "atk"),
  piece("sands", "CrimsonWitchOfFlames", "hp_"),
  piece("goblet", "CrimsonWitchOfFlames", "pyro_dmg_"),
  piece("circlet", "CrimsonWitchOfFlames", "critRate_"),
];

const homa: InventoryWeapon = {
  key: "StaffOfHoma",
  level: 90,
  ascension: 6,
  refinement: 1,
  location: "HuTao",
  lock: false,
};

function builds(partial: Partial<CharacterIndex> = {}): CharacterIndex {
  return {
    key: "HuTao",
    weapons: [
      { key: "StaffOfHoma", teams: 10, strength: 3 },
      { key: "StaffOfTheScarletSands", teams: 4, strength: 2 },
      { key: "Deathmatch", teams: 3, strength: 1.5 },
      { key: "DragonBane", teams: 2, strength: 1 },
    ],
    sets: [{ key: "CrimsonWitchOfFlames", count: 4, teams: 8 }],
    main_stats: {
      sands: [
        { key: "hp_", teams: 8 },
        { key: "em", teams: 2 },
      ],
      goblet: [
        { key: "pyro_dmg_", teams: 9 },
        { key: "em", teams: 1 },
      ],
      circlet: [
        { key: "critRate_", teams: 5 },
        { key: "critDMG_", teams: 4 },
      ],
    },
    talent_importance: {
      teams: 3,
      auto: {
        mean_pct_drop: 1,
        median_pct_drop: 1,
        min_pct_drop: 1,
        max_pct_drop: 1,
        tier: "negligible",
      },
      skill: {
        mean_pct_drop: 20,
        median_pct_drop: 20,
        min_pct_drop: 20,
        max_pct_drop: 20,
        tier: "high",
      },
      burst: {
        mean_pct_drop: 15,
        median_pct_drop: 15,
        min_pct_drop: 15,
        max_pct_drop: 15,
        tier: "high",
      },
      priority: ["skill", "burst", "auto"],
    },
    talent_crown_importance: {
      teams: 3,
      auto: {
        teams: 3,
        mean_pct_gain: 0.1,
        median_pct_gain: 0.1,
        min_pct_gain: 0.1,
        max_pct_gain: 0.1,
      },
      skill: {
        teams: 3,
        mean_pct_gain: 3,
        median_pct_gain: 3,
        min_pct_gain: 3,
        max_pct_gain: 3,
      },
      burst: {
        teams: 3,
        mean_pct_gain: 2,
        median_pct_gain: 2,
        min_pct_gain: 2,
        max_pct_gain: 2,
      },
      priority: ["skill", "burst", "auto"],
    },
    level_importance: {
      teams: 3,
      mean_pct_drop: 5,
      median_pct_drop: 5,
      min_pct_drop: 5,
      max_pct_drop: 5,
      tier: "solid",
    },
    ascension_importance: {
      teams: 3,
      mean_pct_drop: 5,
      median_pct_drop: 5,
      min_pct_drop: 5,
      max_pct_drop: 5,
      tier: "solid",
    },
    weapon_level_importance: {
      weapons: [
        {
          key: "StaffOfHoma",
          teams: 3,
          mean_pct_drop: 5,
          median_pct_drop: 5,
          min_pct_drop: 5,
          max_pct_drop: 5,
          tier: "solid",
        },
      ],
    },
    ...partial,
  };
}

function fullView(
  weapons: InventoryWeapon[] = [homa],
  artifacts: InventoryArtifact[] = fullArtifacts,
  character: CharacterOwned = baseChar,
) {
  return rosterBuildViewFromOwned(character, weapons, artifacts);
}

describe("isBuildComplete", () => {
  it("requires weapon and all five slots", () => {
    assert.equal(isBuildComplete(fullView()), true);
    assert.equal(
      isBuildComplete(fullView([homa], fullArtifacts.slice(0, 4))),
      false,
    );
  });
});

describe("axis helpers", () => {
  it("weaponAxisOk accepts top-3 ranked keys", () => {
    const view = fullView();
    const b = builds();
    assert.equal(weaponAxisOk(view, b), true);
    const low = fullView([{ ...homa, key: "DragonBane" }]);
    assert.equal(weaponAxisOk(low, b), false);
  });

  it("setAxisOk matches recommended piece count", () => {
    assert.equal(setAxisOk(fullView(), builds()), true);
  });

  it("mainsAxisOk requires top-2 mains per slot", () => {
    assert.equal(mainsAxisOk(fullView(), builds()), true);
  });

  it("progressAxisOk uses planner targets from Builds", () => {
    assert.equal(progressAxisOk(fullView(), builds()), true);
    const low = fullView([homa], fullArtifacts, {
      ...baseChar,
      progress: {
        ...baseChar.progress!,
        level: 70,
        ascension: 4,
        talents: { normal: 1, skill: 6, burst: 6 },
      },
    });
    assert.equal(progressAxisOk(low, builds()), false);
  });
});

describe("gradeOwnedBuild", () => {
  it("Built well when progress meets targets (gear does not block)", () => {
    const grade = gradeOwnedBuild({
      view: fullView([{ ...homa, key: "DragonBane" }]),
      builds: builds(),
      nameId: "Hutao",
    });
    assert.equal(grade.bucket, "built_well");
    assert.deepEqual(grade.gaps, []);
    assert.deepEqual(grade.advice, []);
    assert.equal(grade.priority, 0);
    // Goals stay listed once reached; ascension only shows when it lags.
    assert.deepEqual(
      grade.goals.map((step) => step.kind),
      ["level", "normal", "skill", "burst"],
    );
    assert.ok(grade.goals.every((step) => step.current >= step.target));
  });

  it("Needs work when talents/level lag; sorted by impact priority", () => {
    const lowImpact = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          // Skill only missing its crown.
          talents: { normal: 6, skill: 9, burst: 10 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    const highImpact = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          talents: { normal: 6, skill: 6, burst: 6 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    assert.equal(lowImpact.bucket, "needs_work");
    assert.equal(highImpact.bucket, "needs_work");
    // A missing crown counts as its own 9 → 10 gain, not the full drop to 1.
    assert.equal(lowImpact.priority, 3);
    // Skill+burst lag outranks a single skill point.
    assert.ok(highImpact.priority > lowImpact.priority);
    assert.deepEqual(lowImpact.adviceSteps, [
      { kind: "skill", current: 9, target: 10 },
    ]);
    assert.deepEqual(lowImpact.advice, ["Skill 9 → 10"]);
    assert.equal(formatAdviceStep(lowImpact.adviceSteps[0]!), "Skill 9 → 10");
  });

  it("keeps 9/9/9 on track when the only crown left is optional", () => {
    const data = builds();
    const crowns = data.talent_crown_importance!;
    crowns.skill = {
      ...crowns.skill,
      mean_pct_gain: 1.4,
      median_pct_gain: 1.4,
    };
    crowns.burst = { ...crowns.burst, mean_pct_gain: 2, median_pct_gain: 2 };
    const grade = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          talents: { normal: 9, skill: 9, burst: 9 },
        },
      }),
      builds: data,
      nameId: "Hutao",
    });
    assert.equal(grade.bucket, "built_well");
    assert.deepEqual(grade.adviceSteps, []);
    assert.equal(grade.priority, 0);
  });

  it("advice shows current → target for level and talents", () => {
    const grade = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          level: 81,
          ascension: 5,
          talents: { normal: 6, skill: 8, burst: 10 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    assert.equal(grade.bucket, "needs_work");
    assert.deepEqual(grade.adviceSteps, [
      { kind: "level", current: 81, target: 90 },
      { kind: "ascension", current: 5, target: 6 },
      { kind: "skill", current: 8, target: 10 },
    ]);
    assert.deepEqual(grade.advice, [
      "Lv 81 → Lv 90",
      "A5 → A6",
      "Skill 8 → 10",
    ]);
  });

  it("Liked underleveled weapon Needs work only when measured 80→90 impact clears negligible", () => {
    const likedLow = gradeOwnedBuild({
      view: fullView([{ ...homa, level: 70, ascension: 4 }]),
      builds: builds(),
      nameId: "Hutao",
      getWeaponStars: (key) => (key === "StaffOfHoma" ? 5 : 4),
    });
    assert.equal(likedLow.bucket, "needs_work");
    assert.deepEqual(likedLow.gaps, ["weapon"]);
    assert.deepEqual(likedLow.adviceSteps, [
      { kind: "weapon_level", current: 70, target: 90 },
      { kind: "weapon_ascension", current: 4, target: 6 },
    ]);
    assert.deepEqual(likedLow.advice, ["Lv 70 → Lv 90", "A4 → A6"]);

    const negligible = gradeOwnedBuild({
      view: fullView([{ ...homa, level: 70, ascension: 4 }]),
      builds: builds({
        weapon_level_importance: {
          weapons: [
            {
              key: "StaffOfHoma",
              teams: 2,
              mean_pct_drop: 0.5,
              median_pct_drop: 0.4,
              min_pct_drop: 0.2,
              max_pct_drop: 0.8,
              tier: "negligible",
            },
          ],
        },
      }),
      nameId: "Hutao",
      getWeaponStars: (key) => (key === "StaffOfHoma" ? 5 : 4),
    });
    assert.equal(negligible.bucket, "built_well");
    assert.deepEqual(negligible.adviceSteps, []);

    const unscored = gradeOwnedBuild({
      view: fullView([{ ...homa, level: 70, ascension: 4 }]),
      builds: builds({ weapon_level_importance: { weapons: [] } }),
      nameId: "Hutao",
      getWeaponStars: (key) => (key === "StaffOfHoma" ? 5 : 4),
    });
    assert.equal(unscored.bucket, "built_well");
    assert.deepEqual(unscored.adviceSteps, []);

    const wrong = gradeOwnedBuild({
      view: fullView([{ ...homa, key: "DragonBane", level: 1, ascension: 0 }]),
      builds: builds(),
      nameId: "Hutao",
      getWeaponStars: (key) => (key === "StaffOfHoma" ? 5 : 4),
    });
    assert.equal(wrong.bucket, "built_well");
    assert.deepEqual(wrong.gaps, []);
    assert.deepEqual(wrong.adviceSteps, []);

    const likedMaxed = gradeOwnedBuild({
      view: fullView([homa]),
      builds: builds(),
      nameId: "Hutao",
      getWeaponStars: (key) => (key === "StaffOfHoma" ? 5 : 4),
    });
    assert.equal(likedMaxed.bucket, "built_well");
    assert.deepEqual(likedMaxed.adviceSteps, []);
  });

  it("Missing gear still grades on progress", () => {
    const ok = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts.slice(0, 2)),
      builds: builds(),
      nameId: "Hutao",
    });
    assert.equal(ok.bucket, "built_well");
    assert.equal(ok.complete, false);

    const needs = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts.slice(0, 2), {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          talents: { normal: 1, skill: 6, burst: 6 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    assert.equal(needs.bucket, "needs_work");
  });

  it("Ungraded when summary missing", () => {
    const grade = gradeOwnedBuild({
      view: fullView(),
      builds: null,
      nameId: "Hutao",
    });
    assert.equal(grade.bucket, "ungraded");
    assert.equal(grade.ungradedReason, "missing");
    assert.ok(grade.advice.length > 0);
  });

  it("Ungraded when upToDate false or stale name_id", () => {
    const staleFlag = gradeOwnedBuild({
      view: fullView(),
      builds: builds({ upToDate: false }),
      nameId: "Hutao",
    });
    assert.equal(staleFlag.bucket, "ungraded");
    assert.equal(staleFlag.ungradedReason, "stale");

    const staleId = gradeOwnedBuild({
      view: fullView(),
      builds: builds(),
      nameId: "Yae",
    });
    assert.equal(staleId.bucket, "ungraded");
    assert.equal(staleId.ungradedReason, "stale");
  });

  it("Ungraded on summaryError", () => {
    const grade = gradeOwnedBuild({
      view: fullView(),
      builds: builds(),
      nameId: "Hutao",
      summaryError: true,
    });
    assert.equal(grade.bucket, "ungraded");
    assert.equal(grade.ungradedReason, "error");
  });
});

describe("adviceStepIconSrc", () => {
  it("uses UI items for level/ascension and kit URLs for talents", () => {
    assert.equal(
      adviceStepIconSrc("level", null, (n) => `ui:${n}`),
      "ui:UI_ItemIcon_104003",
    );
    assert.equal(
      adviceStepIconSrc("ascension", null, (n) => `ui:${n}`),
      "ui:UI_ItemIcon_104104",
    );
    assert.equal(
      adviceStepIconSrc(
        "skill",
        { auto: "a.webp", skill: "s.webp", burst: "b.webp" },
        (n) => `ui:${n}`,
      ),
      "s.webp",
    );
    assert.equal(
      adviceStepIconSrc("weapon_level", null, (n) => `ui:${n}`, "homa.webp"),
      "homa.webp",
    );
    assert.equal(
      adviceStepIconSrc("burst", null, (n) => `ui:${n}`),
      null,
    );
  });
});

describe("compareGradeRows", () => {
  it("sorts by Stygian usage, then Builds priority, then name", () => {
    const low = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          talents: { normal: 6, skill: 9, burst: 10 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    const high = gradeOwnedBuild({
      view: fullView([homa], fullArtifacts, {
        ...baseChar,
        progress: {
          ...baseChar.progress!,
          talents: { normal: 6, skill: 6, burst: 6 },
        },
      }),
      builds: builds(),
      nameId: "Hutao",
    });
    // Higher usage wins regardless of Builds impact or cream membership.
    const usage = new Map([
      ["Zhongli", 40],
      ["Amber", 90],
    ]);
    assert.ok(
      compareGradeRows(
        { sortName: "Amber", nameId: "Amber", grade: low },
        { sortName: "Zhongli", nameId: "Zhongli", grade: high },
        new Set(["Zhongli"]),
        usage,
      ) < 0,
    );
    // Outside usage, higher Builds priority beats alphabetical.
    assert.ok(high.priority > low.priority);
    assert.ok(
      compareGradeRows(
        { sortName: "Zhongli", nameId: "Zhongli", grade: high },
        { sortName: "Amber", nameId: "Amber", grade: low },
        null,
        null,
      ) < 0,
    );
  });
});

describe("equippedApprovedSets", () => {
  /** Live Lauma: 2pc + 2pc teams next to a 4pc one. */
  const paired = {
    sets: [
      { key: "Gilded", count: 2, teams: 2 },
      { key: "Deepwood", count: 4, teams: 1 },
      { key: "Flower", count: 2, teams: 1 },
    ],
  } as unknown as CharacterIndex;
  const equipped = (
    pieces: Record<string, number>,
    from: CharacterIndex = paired,
  ) => equippedApprovedSets((key) => pieces[key] ?? 0, from);

  it("needs both halves of a 2pc + 2pc build", () => {
    assert.deepEqual(equipped({ Gilded: 2 }), []);
    assert.deepEqual(equipped({ Gilded: 4 }), []);
    assert.deepEqual(equipped({ Gilded: 2, Other: 2 }), []);
    assert.deepEqual(equipped({ Gilded: 2, Flower: 3 }), ["Gilded", "Flower"]);
  });

  it("accepts any set with the same 2-piece bonus, but two different ones", () => {
    const em = ["Wanderer", "Gilded", "Flower"];
    const from = {
      ...paired,
      set_pairs: [
        { sets: [em, em], teams: 2 },
        { sets: [["Noblesse"], em], teams: 1 },
      ],
    } as unknown as CharacterIndex;
    assert.deepEqual(equipped({ Wanderer: 2, Flower: 2 }, from), [
      "Wanderer",
      "Flower",
    ]);
    assert.deepEqual(equipped({ Wanderer: 2, Noblesse: 2 }, from), [
      "Noblesse",
      "Wanderer",
    ]);
    assert.deepEqual(equipped({ Wanderer: 4 }, from), []);
    assert.deepEqual(equipped({ Wanderer: 2, Other: 2 }, from), []);
  });

  it("accepts a set that is top in some team or usually close", () => {
    const row = (key: string, pct_vs_best: number[]) => ({
      key,
      count: 4,
      teams: 2,
      pct_vs_best,
    });
    const from = {
      ...paired,
      set_ranking: [
        row("Usual", [0, 0]),
        row("Close", [-4.9, -5]),
        row("Far", [-5.1, -5.2]),
        row("Sometimes", [0, -12]),
        row("Uncompared", []),
      ],
    } as unknown as CharacterIndex;
    for (const set of ["Usual", "Close", "Sometimes", "Uncompared"]) {
      assert.deepEqual(equipped({ [set]: 4 }, from), [set]);
    }
    assert.deepEqual(equipped({ Far: 4 }, from), []);
  });

  it("passes a full set on its own", () => {
    assert.deepEqual(equipped({ Deepwood: 4 }), ["Deepwood"]);
    assert.deepEqual(equipped({ Deepwood: 2, Gilded: 2 }), []);
  });

  it("passes a lone recommended 2pc, which has no listed partner", () => {
    const lone = {
      sets: [{ key: "Gilded", count: 2, teams: 1 }],
    } as unknown as CharacterIndex;
    assert.deepEqual(equipped({ Gilded: 2 }, lone), ["Gilded"]);
  });
});
