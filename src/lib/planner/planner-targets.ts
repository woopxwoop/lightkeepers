/**
 * Planner target autofill from character Builds impact tiers.
 *
 * Talent: exceptional/high/solid→9, modest→8, negligible→1; 10 when
 *         crowning it (9 → 10) has high impact or better (a solid crown is
 *         optional, so it never raises a target)
 * Level:  exceptional/high/solid→90, modest→80, negligible→70
 * Guide: a talent guide sets a minimum per talent (ADR-0048). It can raise a
 *         target, never lower one.
 * Ascension: exceptional/high/solid→min A6; otherwise leave to level/talent floors
 * Level is then floored by talent/ascension gates (A6 needs 80, not 90).
 */

import {
  classifyUpgradeImpact,
  LEVEL_UPGRADE,
  primaryUpgradePct,
  TALENT_UPGRADE,
  talentCrown,
  type UpgradeImpactLadder,
} from "#lib/investment/upgrade-priority.js";
import {
  gateCharacterConfig,
  MAX_TALENT,
  minAscensionForLevel,
  minAscensionForTalent,
  minLevelForAscension,
  UPGRADE_DEFAULTS,
} from "#lib/planner/upgrade-costs.js";
import type {
  CharacterIndex,
  CharacterLevelImportance,
  CharacterTalentImportance,
  ImportanceImpactTier,
  TalentSlot,
} from "#lib/types/investment.js";
import type {
  CharacterUpgradeConfig,
  UpgradePromoteStep,
} from "#lib/types/upgrade-costs.js";

/** Highest talent level the 1 → 9 drop can justify; 10 needs a required crown. */
export const UNCROWNED_TALENT_MAX = 9;

/** Targets from the drop-to-1 tier alone, before the crown check. */
export const TALENT_LEVEL_BY_TIER: Record<ImportanceImpactTier, number> = {
  exceptional: UNCROWNED_TALENT_MAX,
  high: UNCROWNED_TALENT_MAX,
  solid: UNCROWNED_TALENT_MAX,
  modest: 8,
  negligible: 1,
};

export const CHARACTER_LEVEL_BY_TIER: Record<ImportanceImpactTier, number> = {
  exceptional: 90,
  high: 90,
  solid: 90,
  modest: 80,
  negligible: 70,
};

/** Final ascension (A6) when Builds ascension impact clears these bands. */
const FINAL_ASCENSION_TIERS = new Set<ImportanceImpactTier>([
  "exceptional",
  "high",
  "solid",
]);

export function talentLevelFromTier(tier: ImportanceImpactTier): number {
  return TALENT_LEVEL_BY_TIER[tier];
}

export function characterLevelFromTier(tier: ImportanceImpactTier): number {
  return CHARACTER_LEVEL_BY_TIER[tier];
}

/** Min ascension from stamped/classified ascension importance, else 0. */
export function ascensionFromImportanceTier(
  tier: ImportanceImpactTier | null | undefined,
): number {
  if (!tier) return 0;
  return FINAL_ASCENSION_TIERS.has(tier) ? 6 : 0;
}

function resolveTalentTier(
  importance: CharacterTalentImportance,
  slot: TalentSlot,
): ImportanceImpactTier | null {
  const row = importance[slot];
  if (!row) return null;
  if (row.tier) return row.tier;
  return classifyUpgradeImpact(
    primaryUpgradePct(row.mean_pct_drop, row.median_pct_drop),
    TALENT_UPGRADE,
  ).tier;
}

/** Classify a stamped/derived importance row. Defaults to the level ladder. */
function resolveImportanceTier(
  importance: CharacterLevelImportance | undefined,
  ladder: UpgradeImpactLadder = LEVEL_UPGRADE,
): ImportanceImpactTier | null {
  if (!importance || importance.teams <= 0) return null;
  if (importance.tier) return importance.tier;
  return classifyUpgradeImpact(
    primaryUpgradePct(importance.mean_pct_drop, importance.median_pct_drop),
    ladder,
  ).tier;
}

function talentLevelFromImportance(
  builds: CharacterIndex,
  importance: CharacterTalentImportance,
  slot: TalentSlot,
  key: keyof CharacterUpgradeConfig["talents"],
): number {
  const tier = resolveTalentTier(importance, slot);
  if (!tier) return UPGRADE_DEFAULTS.characterTarget.talents[key];
  if (talentCrown(builds, slot)?.need === "required") return MAX_TALENT;
  return talentLevelFromTier(tier);
}

function talentsFromImportance(
  builds: CharacterIndex,
  importance: CharacterTalentImportance,
): CharacterUpgradeConfig["talents"] {
  return {
    normal: talentLevelFromImportance(builds, importance, "auto", "normal"),
    skill: talentLevelFromImportance(builds, importance, "skill", "skill"),
    burst: talentLevelFromImportance(builds, importance, "burst", "burst"),
  };
}

/** Lift each talent to the guide's minimum. */
function withGuideMinimums(
  talents: CharacterUpgradeConfig["talents"],
  builds: CharacterIndex | null | undefined,
): CharacterUpgradeConfig["talents"] {
  const min = builds?.guide_priority?.talent_min;
  if (!min) return talents;
  return {
    normal: Math.max(talents.normal, min.auto ?? 0),
    skill: Math.max(talents.skill, min.skill ?? 0),
    burst: Math.max(talents.burst, min.burst ?? 0),
  };
}

/** Whether Builds says anything about levels; without it the target is a default. */
export function buildsSuggestTarget(
  builds: CharacterIndex | null | undefined,
): builds is CharacterIndex {
  return (
    Object.keys(builds?.guide_priority?.talent_min ?? {}).length > 0 ||
    [
      builds?.talent_importance,
      builds?.level_importance,
      builds?.ascension_importance,
    ].some((importance) => (importance?.teams ?? 0) > 0)
  );
}

/** Base levels, before constellation bonuses, shared by Builds and the audit. */
export function talentTargetsFromBuilds(
  builds: CharacterIndex | null | undefined,
): CharacterUpgradeConfig["talents"] {
  const talentImp = builds?.talent_importance;
  const hasTalentData = Boolean(talentImp && talentImp.teams > 0);
  return withGuideMinimums(
    hasTalentData
      ? talentsFromImportance(builds!, talentImp!)
      : { ...UPGRADE_DEFAULTS.characterTarget.talents },
    builds,
  );
}

/**
 * Build a gated character target from Builds summary tiers.
 * Missing Builds file / talent data → 70/70 with talents 1/1/1.
 * Missing level data → level 70, then talent/ascension floors.
 */
export function plannerTargetFromBuilds(
  builds: CharacterIndex | null | undefined,
  promotes: UpgradePromoteStep[],
): CharacterUpgradeConfig {
  const talents = talentTargetsFromBuilds(builds);
  const levelTier = resolveImportanceTier(builds?.level_importance);
  const ascensionTier = resolveImportanceTier(builds?.ascension_importance);
  let level = levelTier
    ? characterLevelFromTier(levelTier)
    : UPGRADE_DEFAULTS.characterTarget.level;

  const talentAsc = Math.max(
    minAscensionForTalent(talents.normal),
    minAscensionForTalent(talents.skill),
    minAscensionForTalent(talents.burst),
  );
  const ascFromImportance = ascensionFromImportanceTier(ascensionTier);
  level = Math.max(
    level,
    minLevelForAscension(promotes, Math.max(talentAsc, ascFromImportance)),
  );

  const ascFromLevel = minAscensionForLevel(promotes, level);
  // No Builds importance at all → keep the 70/70 shell (A4 @ 70).
  const ascFromDefault = buildsSuggestTarget(builds)
    ? 0
    : UPGRADE_DEFAULTS.characterTarget.ascension;

  return gateCharacterConfig(
    {
      level,
      ascension: Math.max(
        talentAsc,
        ascFromLevel,
        ascFromImportance,
        ascFromDefault,
      ),
      talents,
    },
    promotes,
  );
}
