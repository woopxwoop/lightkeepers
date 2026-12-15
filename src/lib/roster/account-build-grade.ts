/**
 * Grade owned characters against Builds summaries.
 *
 * Character progress (level / ascension / talents) and liked-weapon investment
 * drive Needs work when measured weapon 80→90 impact clears negligible.
 * Set / mains stay soft asides. Never recommend weapon swaps.
 */

import { rankWeaponsByRarityAndTeams } from "#lib/characters/character-builds.js";
import {
  INVENTORY_ARTIFACT_SLOTS,
  type RosterBuildView,
} from "#lib/roster/roster-build-card.js";
import {
  plannerTargetFromBuilds,
  UNCROWNED_TALENT_MAX,
} from "#lib/planner/planner-targets.js";
import { isStaleBuildSummary } from "#lib/roster/stale-build-summary.js";
import {
  LEVEL_UPGRADE,
  primaryUpgradePct,
  resolveUpgradeImpact,
  talentCrown,
} from "#lib/investment/upgrade-priority.js";
import type {
  CharacterIndex,
  CharacterWeaponLevelGain,
  ImportanceImpactTier,
  TalentSlot,
} from "#lib/types/investment.js";
import type { UpgradePromoteStep } from "#lib/types/upgrade-costs.js";
import { UPGRADE_DEFAULTS } from "#lib/planner/upgrade-costs.js";

/** Unlock table for gating planner targets when the upgrade catalog isn’t loaded. */
const GRADE_CHARACTER_PROMOTES: UpgradePromoteStep[] = [
  { promoteLevel: 0, mora: 0, unlockMaxLevel: 20, items: [] },
  { promoteLevel: 1, mora: 0, unlockMaxLevel: 40, items: [] },
  { promoteLevel: 2, mora: 0, unlockMaxLevel: 50, items: [] },
  { promoteLevel: 3, mora: 0, unlockMaxLevel: 60, items: [] },
  { promoteLevel: 4, mora: 0, unlockMaxLevel: 70, items: [] },
  { promoteLevel: 5, mora: 0, unlockMaxLevel: 80, items: [] },
  { promoteLevel: 6, mora: 0, unlockMaxLevel: 90, items: [] },
];

const WEAPON_OK_MAX_RANK = 3;
const MAIN_OK_MAX_RANK = 2;

/** Liked-weapon investment target when measured 80→90 impact clears negligible. */
export const WEAPON_GRADE_TARGET = UPGRADE_DEFAULTS.weaponTarget;

/** Recommend L90 when measured weapon-level impact is above negligible. */
const WEAPON_LEVEL_RECOMMEND_TIERS = new Set<ImportanceImpactTier>([
  "exceptional",
  "high",
  "solid",
  "modest",
]);

export type AccountBuildBucket = "built_well" | "needs_work" | "ungraded";

/** Soft gear axes (aside only) plus the progress axis that drives the bucket. */
export type AccountBuildAxis = "weapon" | "set" | "mains" | "progress";

export type AccountBuildNameResolvers = {
  getWeaponStars?: (key: string) => number;
  getWeaponName?: (key: string) => string | null | undefined;
  getSetName?: (key: string) => string | null | undefined;
  translateStat?: (key: string) => string;
};

/** Progress advice axis for icons / current→target copy. */
export type AccountBuildAdviceKind =
  | "level"
  | "ascension"
  | "normal"
  | "skill"
  | "burst"
  | "weapon_level"
  | "weapon_ascension";

export type AccountBuildAdviceStep = {
  kind: AccountBuildAdviceKind;
  current: number;
  target: number;
};

export type AccountBuildGrade = {
  bucket: AccountBuildBucket;
  /** Whether weapon + five artifact slots are equipped (informational). */
  complete: boolean;
  /** Axis checks when a usable summary exists; null when ungraded. */
  axes: Record<AccountBuildAxis, boolean> | null;
  /** Axes that drive Needs work (character progress and/or liked-weapon lag). */
  gaps: AccountBuildAxis[];
  /** Structured progress gaps (current → target). Empty when Built well / ungraded copy. */
  adviceSteps: AccountBuildAdviceStep[];
  /**
   * Every level and talent goal, reached or not, plus ascension and weapon
   * steps when they lag. Empty when ungraded.
   */
  goals: AccountBuildAdviceStep[];
  /** Text lines — formatted steps, or ungraded guidance. */
  advice: string[];
  /** Soft gear tips; do not affect the bucket. */
  aside: string[];
  /**
   * Higher = upgrade first within Needs work.
   * Sum of Builds % impact for lagging level/ascension/talent slots.
   */
  priority: number;
  /** Why Ungraded, when applicable. */
  ungradedReason: "missing" | "stale" | "error" | null;
};

/** Genshin UI item stems for level / ascension advice icons. */
const ACCOUNT_BUILD_ADVICE_UI_ICON: Partial<
  Record<AccountBuildAdviceKind, string>
> = {
  level: "UI_ItemIcon_104003",
  ascension: "UI_ItemIcon_104104",
};

/** Resolve advice icon: level/ascension UI items, kit talents, or weapon icon. */
export function adviceStepIconSrc(
  kind: AccountBuildAdviceKind,
  talents?: {
    auto: string | null;
    skill: string | null;
    burst: string | null;
  } | null,
  uiAssetUrl: (uiName: string) => string = (n) => n,
  weaponIcon: string | null = null,
): string | null {
  if (kind === "weapon_level" || kind === "weapon_ascension") {
    return weaponIcon;
  }
  const ui = ACCOUNT_BUILD_ADVICE_UI_ICON[kind];
  if (ui) return uiAssetUrl(ui);
  if (!talents) return null;
  if (kind === "normal") return talents.auto;
  if (kind === "skill") return talents.skill;
  if (kind === "burst") return talents.burst;
  return null;
}

export function formatAdviceStep(step: AccountBuildAdviceStep): string {
  switch (step.kind) {
    case "level":
    case "weapon_level":
      return `Lv ${step.current} → Lv ${step.target}`;
    case "ascension":
    case "weapon_ascension":
      return `A${step.current} → A${step.target}`;
    case "normal":
      return `NA ${step.current} → ${step.target}`;
    case "skill":
      return `Skill ${step.current} → ${step.target}`;
    case "burst":
      return `Burst ${step.current} → ${step.target}`;
  }
}

export function isBuildComplete(view: RosterBuildView): boolean {
  if (!view.weapon?.key) return false;
  for (const slot of INVENTORY_ARTIFACT_SLOTS) {
    if (!view.piecesBySlot[slot]) return false;
  }
  return true;
}

export function weaponAxisOk(
  view: RosterBuildView,
  builds: CharacterIndex,
  getStars: (key: string) => number = () => 0,
): boolean {
  const key = view.weapon?.key;
  if (!key) return false;
  const ranked = rankWeaponsByRarityAndTeams(builds.weapons, getStars);
  if (ranked.length === 0) return true;
  const idx = ranked.findIndex((row) => row.key === key);
  return idx >= 0 && idx < WEAPON_OK_MAX_RANK;
}

/**
 * OK when any recommended set entry is met (equipped count ≥ recommended count
 * for that key). Empty recommendations → OK.
 */
export function setAxisOk(
  view: RosterBuildView,
  builds: CharacterIndex,
): boolean {
  const recommended = builds.sets ?? [];
  if (recommended.length === 0) return true;
  const byKey = new Map(
    view.setCounts.map((row) => [row.setKey, row.count] as const),
  );
  return recommended.some((rec) => (byKey.get(rec.key) ?? 0) >= rec.count);
}

export const MAIN_SLOTS = ["sands", "goblet", "circlet"] as const;

const CRIT_MAINS = new Set(["critRate_", "critDMG_"]);

/**
 * One main-stat slot: OK when unranked, or the equipped main is a top-2 pick.
 * On the circlet CRIT Rate and CRIT DMG count as the same pick: which one
 * fits depends on the rest of the build's crit ratio, and sim configs often
 * list only one of them.
 */
export function mainStatSlotOk(
  view: RosterBuildView,
  builds: CharacterIndex,
  slot: (typeof MAIN_SLOTS)[number],
): boolean {
  const ranked = builds.main_stats?.[slot] ?? [];
  if (ranked.length === 0) return true;
  const piece = view.piecesBySlot[slot];
  if (!piece) return false;
  const top = ranked.slice(0, MAIN_OK_MAX_RANK).map((row) => row.key);
  if (top.includes(piece.mainStatKey)) return true;
  return (
    slot === "circlet" &&
    CRIT_MAINS.has(piece.mainStatKey) &&
    top.some((key) => CRIT_MAINS.has(key))
  );
}

export function mainsAxisOk(
  view: RosterBuildView,
  builds: CharacterIndex,
): boolean {
  return MAIN_SLOTS.every((slot) => mainStatSlotOk(view, builds, slot));
}

export function progressAxisOk(
  view: RosterBuildView,
  builds: CharacterIndex,
  promotes: UpgradePromoteStep[] = GRADE_CHARACTER_PROMOTES,
): boolean {
  const target = plannerTargetFromBuilds(builds, promotes);
  const p = view.progress;
  if (p.level < target.level) return false;
  if (p.ascension < target.ascension) return false;
  if (p.talents.normal < target.talents.normal) return false;
  if (p.talents.skill < target.talents.skill) return false;
  if (p.talents.burst < target.talents.burst) return false;
  return true;
}

function usableSummary(
  builds: CharacterIndex | null | undefined,
  nameId: string | null | undefined,
): boolean {
  if (!builds) return false;
  if (builds.upToDate === false) return false;
  if (isStaleBuildSummary(nameId)) return false;
  return true;
}

function setLabel(key: string, resolvers: AccountBuildNameResolvers): string {
  return resolvers.getSetName?.(key)?.trim() || key;
}

function statLabel(key: string, resolvers: AccountBuildNameResolvers): string {
  return resolvers.translateStat?.(key) || key;
}

function joinNames(names: string[], max = 3): string {
  const slice = names.slice(0, max);
  if (slice.length === 0) return "";
  if (slice.length === 1) return slice[0]!;
  if (slice.length === 2) return `${slice[0]} or ${slice[1]}`;
  return `${slice.slice(0, -1).join(", ")}, or ${slice[slice.length - 1]}`;
}

function topSetAdvice(
  builds: CharacterIndex,
  resolvers: AccountBuildNameResolvers,
): string | null {
  const recommended = builds.sets ?? [];
  if (recommended.length === 0) return null;
  const best = recommended[0]!;
  const name = setLabel(best.key, resolvers);
  return `Set: ${name} ${best.count}pc`;
}

function mainsAdvice(
  view: RosterBuildView,
  builds: CharacterIndex,
  resolvers: AccountBuildNameResolvers,
): string | null {
  const parts: string[] = [];
  for (const slot of MAIN_SLOTS) {
    const ranked = builds.main_stats?.[slot] ?? [];
    if (ranked.length === 0) continue;
    const piece = view.piecesBySlot[slot];
    const idx = piece
      ? ranked.findIndex((row) => row.key === piece.mainStatKey)
      : -1;
    if (piece && idx >= 0 && idx < MAIN_OK_MAX_RANK) continue;
    const options = ranked
      .slice(0, MAIN_OK_MAX_RANK)
      .map((row) => statLabel(row.key, resolvers));
    const slotLabel =
      slot === "sands" ? "Sands" : slot === "goblet" ? "Goblet" : "Circlet";
    parts.push(`${slotLabel} ${joinNames(options)}`);
  }
  if (parts.length === 0) return null;
  return `Mains: ${parts.join(" · ")}`;
}

/** Level, ascension and talents against the Builds target, met or not. */
function progressGoals(
  view: RosterBuildView,
  builds: CharacterIndex,
  promotes: UpgradePromoteStep[],
): AccountBuildAdviceStep[] {
  const target = plannerTargetFromBuilds(builds, promotes);
  const p = view.progress;
  return [
    { kind: "level", current: p.level, target: target.level },
    { kind: "ascension", current: p.ascension, target: target.ascension },
    { kind: "normal", current: p.talents.normal, target: target.talents.normal },
    { kind: "skill", current: p.talents.skill, target: target.talents.skill },
    { kind: "burst", current: p.talents.burst, target: target.talents.burst },
  ];
}

function isGap(step: AccountBuildAdviceStep): boolean {
  return step.current < step.target;
}

/**
 * Hard weapon steps only when equipped weapon is Builds-OK, has measured
 * 80→90 impact above negligible, and is underinvested. Wrong / missing /
 * unscored / negligible weapons stay silent (no swap tips).
 */
function weaponProgressAdviceSteps(
  view: RosterBuildView,
  builds: CharacterIndex,
  getStars: (key: string) => number = () => 0,
): AccountBuildAdviceStep[] {
  if (!weaponAxisOk(view, builds, getStars)) return [];
  const w = view.weapon;
  if (!w?.key) return [];
  if (!shouldRecommendWeaponLevel90(builds, w.key)) return [];

  const steps: AccountBuildAdviceStep[] = [];
  if (w.level < WEAPON_GRADE_TARGET.level) {
    steps.push({
      kind: "weapon_level",
      current: w.level,
      target: WEAPON_GRADE_TARGET.level,
    });
  }
  if (w.ascension < WEAPON_GRADE_TARGET.ascension) {
    steps.push({
      kind: "weapon_ascension",
      current: w.ascension,
      target: WEAPON_GRADE_TARGET.ascension,
    });
  }
  return steps;
}

/** Measured 80→90 row for one weapon key, if any. */
function weaponLevelImportanceForKey(
  builds: CharacterIndex,
  weaponKey: string,
): CharacterWeaponLevelGain | null {
  const rows = builds.weapon_level_importance?.weapons;
  if (!rows?.length) return null;
  return rows.find((row) => row.key === weaponKey) ?? null;
}

function resolveWeaponLevelTier(
  builds: CharacterIndex,
  weaponKey: string,
): ImportanceImpactTier | null {
  const row = weaponLevelImportanceForKey(builds, weaponKey);
  if (!row || row.teams <= 0) return null;
  const pct = primaryUpgradePct(row.mean_pct_drop, row.median_pct_drop);
  return resolveUpgradeImpact(
    row.tier,
    pct,
    LEVEL_UPGRADE,
    builds.impact_tiers?.weapon_levels,
  ).tier;
}

function shouldRecommendWeaponLevel90(
  builds: CharacterIndex,
  weaponKey: string,
): boolean {
  const tier = resolveWeaponLevelTier(builds, weaponKey);
  return tier != null && WEAPON_LEVEL_RECOMMEND_TIERS.has(tier);
}

function slotImpactPct(
  row: { mean_pct_drop: number; median_pct_drop: number } | null | undefined,
): number {
  if (!row) return 0;
  return Math.abs(primaryUpgradePct(row.mean_pct_drop, row.median_pct_drop));
}

/** Impact of raising a talent: just the crown step once it already sits at 9. */
function talentImpactPct(
  builds: CharacterIndex,
  slot: TalentSlot,
  current: number,
): number {
  if (current >= UNCROWNED_TALENT_MAX) {
    return Math.abs(talentCrown(builds, slot)?.gain ?? 0);
  }
  return slotImpactPct(builds.talent_importance?.[slot]);
}

/**
 * Rank Needs work characters by Builds impact of unfinished level/talent work.
 */
function progressPriority(
  view: RosterBuildView,
  builds: CharacterIndex,
  promotes: UpgradePromoteStep[] = GRADE_CHARACTER_PROMOTES,
): number {
  const target = plannerTargetFromBuilds(builds, promotes);
  const p = view.progress;
  let score = 0;
  if (p.level < target.level) {
    score += slotImpactPct(builds.level_importance);
  }
  if (p.ascension < target.ascension) {
    score += slotImpactPct(builds.ascension_importance);
  }
  if (p.talents.normal < target.talents.normal) {
    score += talentImpactPct(builds, "auto", p.talents.normal);
  }
  if (p.talents.skill < target.talents.skill) {
    score += talentImpactPct(builds, "skill", p.talents.skill);
  }
  if (p.talents.burst < target.talents.burst) {
    score += talentImpactPct(builds, "burst", p.talents.burst);
  }
  return score;
}

/** Soft set/mains notes only — never weapon swaps, never drives the bucket. */
function gearAside(
  view: RosterBuildView,
  builds: CharacterIndex,
  resolvers: AccountBuildNameResolvers,
): string[] {
  const aside: string[] = [];
  if (!setAxisOk(view, builds)) {
    const line = topSetAdvice(builds, resolvers);
    if (line) aside.push(line);
  }
  if (!mainsAxisOk(view, builds)) {
    const line = mainsAdvice(view, builds, resolvers);
    if (line) aside.push(line);
  }
  return aside;
}

/**
 * Grade one owned build view against its Builds summary.
 * Pass `summaryError: true` when the fetch threw (Ungraded · error).
 */
export function gradeOwnedBuild(input: {
  view: RosterBuildView;
  builds: CharacterIndex | null | undefined;
  /** Roster / kit name_id for stale-summary checks. */
  nameId?: string | null;
  summaryError?: boolean;
  getWeaponStars?: (key: string) => number;
  getWeaponName?: (key: string) => string | null | undefined;
  getSetName?: (key: string) => string | null | undefined;
  translateStat?: (key: string) => string;
  promotes?: UpgradePromoteStep[];
}): AccountBuildGrade {
  const resolvers: AccountBuildNameResolvers = {
    getWeaponStars: input.getWeaponStars,
    getWeaponName: input.getWeaponName,
    getSetName: input.getSetName,
    translateStat: input.translateStat,
  };
  const complete = isBuildComplete(input.view);

  if (input.summaryError) {
    return {
      bucket: "ungraded",
      complete,
      axes: null,
      gaps: [],
      adviceSteps: [],
      goals: [],
      advice: ["Retry loading Builds, then open the character page"],
      aside: [],
      priority: 0,
      ungradedReason: "error",
    };
  }

  if (!usableSummary(input.builds, input.nameId)) {
    const reason: "missing" | "stale" =
      input.builds?.upToDate === false || isStaleBuildSummary(input.nameId)
        ? "stale"
        : "missing";
    return {
      bucket: "ungraded",
      complete,
      axes: null,
      gaps: [],
      adviceSteps: [],
      goals: [],
      advice:
        reason === "stale"
          ? ["Builds is outdated — check the character page for guides"]
          : ["No Builds data yet — open the character page when available"],
      aside: [],
      priority: 0,
      ungradedReason: reason,
    };
  }

  const builds = input.builds!;
  const getStars = input.getWeaponStars ?? (() => 0);
  const promotes = input.promotes ?? GRADE_CHARACTER_PROMOTES;
  const axes: Record<AccountBuildAxis, boolean> = {
    weapon: weaponAxisOk(input.view, builds, getStars),
    set: setAxisOk(input.view, builds),
    mains: mainsAxisOk(input.view, builds),
    progress: progressAxisOk(input.view, builds, promotes),
  };
  const progressOk = axes.progress;
  const progress = progressGoals(input.view, builds, promotes);
  const progressSteps = progressOk ? [] : progress.filter(isGap);
  const weaponSteps = weaponProgressAdviceSteps(input.view, builds, getStars);
  const adviceSteps = [...progressSteps, ...weaponSteps];
  // Ascension follows level, so it only shows when it lags on its own.
  const goals = [
    ...progress.filter((step) => step.kind !== "ascension" || isGap(step)),
    ...weaponSteps,
  ];
  const gaps: AccountBuildAxis[] = [];
  if (!progressOk) gaps.push("progress");
  if (weaponSteps.length > 0) gaps.push("weapon");
  const needsWork = gaps.length > 0;
  const priority = progressOk
    ? 0
    : progressPriority(input.view, builds, promotes);

  return {
    bucket: needsWork ? "needs_work" : "built_well",
    complete,
    axes,
    gaps,
    adviceSteps,
    goals,
    advice: needsWork
      ? adviceSteps.length > 0
        ? adviceSteps.map(formatAdviceStep)
        : ["Raise level, ascension, or talents"]
      : [],
    // Soft set/mains only on Needs work — never weapon swaps.
    aside: needsWork ? gearAside(input.view, builds, resolvers) : [],
    priority,
    ungradedReason: null,
  };
}

export function compareGradeRows(
  a: { grade: AccountBuildGrade; sortName: string; nameId?: string },
  b: { grade: AccountBuildGrade; sortName: string; nameId?: string },
  _creamNameIds?: ReadonlySet<string> | null,
  usageByNameId?: ReadonlyMap<string, number> | null,
): number {
  if (usageByNameId && usageByNameId.size > 0) {
    const aUsage = (a.nameId && usageByNameId.get(a.nameId)) || 0;
    const bUsage = (b.nameId && usageByNameId.get(b.nameId)) || 0;
    if (aUsage !== bUsage) return bUsage - aUsage;
  }
  // Usage ties / missing — highest Builds upgrade impact first.
  if (a.grade.priority !== b.grade.priority) {
    return b.grade.priority - a.grade.priority;
  }
  return a.sortName.localeCompare(b.sortName);
}
