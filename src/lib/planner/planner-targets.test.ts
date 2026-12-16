/**
 * Unit tests for planner target autofill from Builds impact tiers.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ascensionFromImportanceTier,
  CHARACTER_LEVEL_BY_TIER,
  characterLevelFromTier,
  plannerTargetFromBuilds,
  TALENT_LEVEL_BY_TIER,
  talentLevelFromTier,
} from "./planner-targets.ts";
import type {
  CharacterIndex,
  CharacterTalentImportance,
  ImportanceImpactTier,
  TalentSlot,
} from "../types/investment.ts";
import type { UpgradePromoteStep } from "../types/upgrade-costs.ts";
import { UPGRADE_DEFAULTS } from "./upgrade-costs.ts";

const PROMOTES: UpgradePromoteStep[] = [
  { promoteLevel: 0, mora: 0, unlockMaxLevel: 20, items: [] },
  { promoteLevel: 1, mora: 0, unlockMaxLevel: 40, items: [] },
  { promoteLevel: 2, mora: 0, unlockMaxLevel: 50, items: [] },
  { promoteLevel: 3, mora: 0, unlockMaxLevel: 60, items: [] },
  { promoteLevel: 4, mora: 0, unlockMaxLevel: 70, items: [] },
  { promoteLevel: 5, mora: 0, unlockMaxLevel: 80, items: [] },
  { promoteLevel: 6, mora: 0, unlockMaxLevel: 90, items: [] },
];

function slot(tier: ImportanceImpactTier | null, mean = 10) {
  return {
    mean_pct_drop: mean,
    median_pct_drop: mean,
    min_pct_drop: mean,
    max_pct_drop: mean,
    tier,
  };
}

function crowns(gains: Partial<Record<TalentSlot, number>>) {
  const row = (gain: number | undefined) => ({
    teams: gain == null ? 0 : 3,
    mean_pct_gain: gain ?? 0,
    median_pct_gain: gain ?? 0,
    min_pct_gain: gain ?? 0,
    max_pct_gain: gain ?? 0,
  });
  return {
    teams: 3,
    auto: row(gains.auto),
    skill: row(gains.skill),
    burst: row(gains.burst),
    priority: ["auto", "skill", "burst"] as TalentSlot[],
  };
}

function importance(
  tier: ImportanceImpactTier,
): NonNullable<CharacterIndex["level_importance"]> {
  return {
    teams: 3,
    mean_pct_drop: 5,
    median_pct_drop: 5,
    min_pct_drop: 5,
    max_pct_drop: 5,
    tier,
  };
}

function builds(partial: {
  talent?: Partial<NonNullable<CharacterIndex["talent_importance"]>>;
  level?: Partial<NonNullable<CharacterIndex["level_importance"]>> | null;
  ascension?: Partial<
    NonNullable<CharacterIndex["ascension_importance"]>
  > | null;
  crown?: Partial<Record<TalentSlot, number>>;
}): CharacterIndex {
  return {
    key: "Test",
    weapons: [],
    sets: [],
    main_stats: { sands: [], goblet: [], circlet: [] },
    substat_rolls_liquid: { teams: 0, configs: 0, mean: {}, ranked: [] },
    talent_importance: {
      teams: 3,
      auto: slot("high"),
      skill: slot("solid"),
      burst: slot("negligible"),
      priority: ["auto", "skill", "burst"],
      ...partial.talent,
    },
    talent_crown_importance: partial.crown && crowns(partial.crown),
    level_importance:
      partial.level === null
        ? undefined
        : {
            ...importance("solid"),
            ...partial.level,
          },
    ascension_importance:
      partial.ascension == null
        ? undefined
        : {
            ...importance("solid"),
            ...partial.ascension,
          },
  };
}

describe("planner tier → number maps", () => {
  it("maps talent and level tiers to the agreed stops", () => {
    assert.equal(talentLevelFromTier("exceptional"), 9);
    assert.equal(talentLevelFromTier("high"), 9);
    assert.equal(talentLevelFromTier("solid"), 9);
    assert.equal(talentLevelFromTier("modest"), 8);
    assert.equal(talentLevelFromTier("negligible"), 1);
    assert.equal(characterLevelFromTier("exceptional"), 90);
    assert.equal(characterLevelFromTier("high"), 90);
    assert.equal(characterLevelFromTier("solid"), 90);
    assert.equal(characterLevelFromTier("modest"), 80);
    assert.equal(characterLevelFromTier("negligible"), 70);
    assert.equal(TALENT_LEVEL_BY_TIER.high, 9);
    assert.equal(CHARACTER_LEVEL_BY_TIER.negligible, 70);
  });

  it("maps ascension importance to A6 only for exceptional/high/solid", () => {
    assert.equal(ascensionFromImportanceTier("exceptional"), 6);
    assert.equal(ascensionFromImportanceTier("high"), 6);
    assert.equal(ascensionFromImportanceTier("solid"), 6);
    assert.equal(ascensionFromImportanceTier("modest"), 0);
    assert.equal(ascensionFromImportanceTier("negligible"), 0);
    assert.equal(ascensionFromImportanceTier(null), 0);
  });
});

describe("plannerTargetFromBuilds", () => {
  it("maps stamped talent + level tiers", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("exceptional"),
          skill: slot("modest"),
          burst: slot("negligible"),
        },
        level: { tier: "high" },
      }),
      PROMOTES,
    );
    assert.equal(target.talents.normal, 9);
    assert.equal(target.talents.skill, 8);
    assert.equal(target.talents.burst, 1);
    assert.equal(target.level, 90);
    assert.equal(target.ascension, 6);
  });

  it("floors modest level to A6 / 80 when a talent needs crowns, not 90", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("high"),
          skill: slot("solid"),
          burst: slot("solid"),
        },
        level: { tier: "modest" },
        crown: { auto: 3 },
      }),
      PROMOTES,
    );
    assert.equal(target.talents.normal, 10);
    assert.equal(target.level, 80);
    assert.equal(target.ascension, 6);
  });

  it("crowns high-or-better 9 → 10 gains, however big the drop to 1 is", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          // Breakpoint talent: huge drop to 1, nothing from the crown.
          auto: slot("high"),
          skill: slot("solid"),
          burst: slot("modest"),
        },
        crown: {
          auto: 0.4,
          skill: 2.5,
          burst: 2.5,
        },
      }),
      PROMOTES,
    );
    assert.deepEqual(target.talents, { normal: 9, skill: 10, burst: 10 });
  });

  it("leaves a solid crown optional: the 1 → 9 drop sets the target", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("high"),
          skill: slot("modest"),
          burst: slot("solid"),
        },
        crown: { auto: 2.3, skill: 1.5, burst: 2.4 },
      }),
      PROMOTES,
    );
    assert.deepEqual(target.talents, { normal: 9, skill: 8, burst: 10 });
  });

  it("prefers the stamped crown tier over the fallback ladder", () => {
    const data = builds({ crown: { auto: 1, skill: 3 } });
    data.talent_crown_importance!.auto.tier = "high";
    data.talent_crown_importance!.skill.tier = "solid";
    const target = plannerTargetFromBuilds(data, PROMOTES);
    assert.equal(target.talents.normal, 10);
    assert.equal(target.talents.skill, 9);
  });

  it("stops at 9 for a slot with no crown sample", () => {
    const target = plannerTargetFromBuilds(
      builds({ talent: { skill: slot("exceptional") }, crown: { auto: 3 } }),
      PROMOTES,
    );
    assert.equal(target.talents.normal, 10);
    assert.equal(target.talents.skill, 9);
  });

  it("keeps negligible level at 70 when talents stay low", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("negligible"),
          skill: slot("negligible"),
          burst: slot("negligible"),
        },
        level: { tier: "negligible" },
      }),
      PROMOTES,
    );
    assert.equal(target.talents.normal, 1);
    assert.equal(target.level, 70);
    assert.equal(target.ascension, 4);
  });

  it("forces A6 when ascension importance is solid even with low talents", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("negligible"),
          skill: slot("negligible"),
          burst: slot("negligible"),
        },
        level: { tier: "modest" },
        ascension: { tier: "solid" },
      }),
      PROMOTES,
    );
    assert.equal(target.level, 80);
    assert.equal(target.ascension, 6);
  });

  it("does not force A6 when ascension importance is modest", () => {
    const target = plannerTargetFromBuilds(
      builds({
        talent: {
          auto: slot("negligible"),
          skill: slot("negligible"),
          burst: slot("negligible"),
        },
        level: { tier: "modest" },
        ascension: { tier: "modest" },
      }),
      PROMOTES,
    );
    assert.equal(target.level, 80);
    assert.equal(target.ascension, 5);
  });

  it("derives level and ascension from pct when tier is null", () => {
    const lowTalents = {
      auto: slot("negligible"),
      skill: slot("negligible"),
      burst: slot("negligible"),
    };

    const high = plannerTargetFromBuilds(
      builds({
        talent: lowTalents,
        level: { tier: null, mean_pct_drop: 9, median_pct_drop: 9 },
        ascension: { tier: null, mean_pct_drop: 9, median_pct_drop: 9 },
      }),
      PROMOTES,
    );
    assert.equal(high.level, 90);
    assert.equal(high.ascension, 6);

    const mid = plannerTargetFromBuilds(
      builds({
        talent: lowTalents,
        level: { tier: null, mean_pct_drop: 3, median_pct_drop: 3 },
        ascension: { tier: null, mean_pct_drop: 3, median_pct_drop: 3 },
      }),
      PROMOTES,
    );
    assert.equal(mid.level, 80);
    assert.equal(mid.ascension, 5);

    const low = plannerTargetFromBuilds(
      builds({
        talent: lowTalents,
        level: { tier: null, mean_pct_drop: 1, median_pct_drop: 1 },
        ascension: { tier: null, mean_pct_drop: 1, median_pct_drop: 1 },
      }),
      PROMOTES,
    );
    assert.equal(low.level, 70);
    assert.equal(low.ascension, 4);
  });

  it("falls back omitted talent slots on a scored summary", () => {
    const target = plannerTargetFromBuilds(
      {
        ...builds({}),
        talent_importance: {
          teams: 3,
          auto: slot("high"),
          skill: slot("solid"),
          priority: ["auto", "skill"],
        } as CharacterTalentImportance,
      },
      PROMOTES,
    );
    assert.equal(target.talents.normal, 9);
    assert.equal(target.talents.skill, 9);
    assert.equal(
      target.talents.burst,
      UPGRADE_DEFAULTS.characterTarget.talents.burst,
    );
  });

  it("falls back to 70/70 with 1/1/1 when Builds importance is missing", () => {
    const target = plannerTargetFromBuilds(
      {
        key: "Empty",
        weapons: [],
        sets: [],
        main_stats: { sands: [], goblet: [], circlet: [] },
        substat_rolls_liquid: { teams: 0, configs: 0, mean: {}, ranked: [] },
      },
      PROMOTES,
    );
    assert.equal(target.talents.normal, 1);
    assert.equal(target.talents.skill, 1);
    assert.equal(target.talents.burst, 1);
    assert.equal(target.level, 70);
    assert.equal(target.ascension, 4);
  });
});
