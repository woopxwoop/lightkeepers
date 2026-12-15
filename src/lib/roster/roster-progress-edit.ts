/**
 * Pure edit steps for the roster build card (constellations, talents, level).
 * Each returns the next progress to commit, or `null` when nothing changes.
 */

import type { RosterProgress } from "#lib/definitions.js";
import {
  MAX_ASCENSION,
  MAX_TALENT,
  clampLevelToAscension,
  levelCapForAscension,
} from "#lib/planner/upgrade-costs.js";
import { MAX_CONSTELLATION } from "#lib/roster/roster-progress.js";

export type TalentSlot = "normal" | "skill" | "burst";

export type LevelField = "level" | "cap";

/** Resulting constellation if the user activates constellation `index`. */
export function constellationAfterActivate(
  current: number,
  index: number,
): number {
  const clamped = Math.max(0, Math.min(MAX_CONSTELLATION, index));
  const next = current >= clamped ? clamped - 1 : clamped;
  return Math.max(0, Math.min(MAX_CONSTELLATION, next));
}

/** Click Cn: unlock through n, or drop to n−1 if already unlocked. */
export function activateConstellation(
  progress: RosterProgress,
  index: number,
): RosterProgress {
  return {
    ...progress,
    constellation: constellationAfterActivate(progress.constellation, index),
    talents: { ...progress.talents },
    weapon: progress.weapon,
  };
}

export function stepConstellation(
  progress: RosterProgress,
  delta: number,
): RosterProgress {
  return {
    ...progress,
    constellation: Math.max(
      0,
      Math.min(MAX_CONSTELLATION, progress.constellation + delta),
    ),
    talents: { ...progress.talents },
    weapon: progress.weapon,
  };
}

export function stepTalent(
  progress: RosterProgress,
  slot: TalentSlot,
  delta: number,
): RosterProgress | null {
  const cur = progress.talents[slot];
  const next = Math.max(1, Math.min(MAX_TALENT, cur + delta));
  if (next === cur) return null;
  return {
    ...progress,
    talents: { ...progress.talents, [slot]: next },
    weapon: progress.weapon,
  };
}

/** Ascension whose level cap is nearest to a typed cap (ties → lower). */
export function ascensionForCapInput(raw: number): number {
  const target = Math.round(raw);
  let best = 0;
  let bestDist = Infinity;
  for (let a = 0; a <= MAX_ASCENSION; a++) {
    const cap = levelCapForAscension(a);
    const dist = Math.abs(cap - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = a;
    }
  }
  return best;
}

/** Text a level field starts from when it opens for editing. */
export function levelFieldDraft(
  progress: RosterProgress,
  field: LevelField,
): string {
  return field === "level"
    ? String(progress.level)
    : String(levelCapForAscension(progress.ascension));
}

/**
 * Apply a typed level / cap. A level goes through
 * {@link progressWithExactLevel} (ascension follows it); a cap picks the
 * ascension and clamps the level. `null` when the text is empty (a cleared field
 * cancels; `Number("")` would be 0 and save level 1), not a number, or
 * changes nothing.
 */
export function progressWithLevelInput(
  progress: RosterProgress,
  field: LevelField,
  text: string,
): RosterProgress | null {
  // A typed level moves ascension as needed, same as the quick editor.
  if (field === "level") return progressWithExactLevel(progress, text);
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const raw = Number(trimmed);
  if (!Number.isFinite(raw)) return null;
  const { level, ascension } = clampLevelToAscension(
    progress.level,
    ascensionForCapInput(raw),
  );
  if (level === progress.level && ascension === progress.ascension) {
    return null;
  }
  return {
    ...progress,
    level,
    ascension,
    talents: { ...progress.talents },
    weapon: progress.weapon,
  };
}

/** One chip in the quick editor's level row: a cap, before or after ascending. */
export type LevelMilestone = {
  label: string;
  level: number;
  ascension: number;
};

/**
 * Level and ascension as one ordered row: `1 · 20 · 20+ · 40 · … · 80+ · 90`.
 * "+" is ascended at that cap. Every pair here is reachable in game.
 */
export const LEVEL_MILESTONES: readonly LevelMilestone[] = (() => {
  const out: LevelMilestone[] = [{ label: "1", level: 1, ascension: 0 }];
  for (let a = 0; a <= MAX_ASCENSION; a++) {
    const cap = levelCapForAscension(a);
    out.push({ label: String(cap), level: cap, ascension: a });
    if (a < MAX_ASCENSION) {
      out.push({ label: `${cap}+`, level: cap, ascension: a + 1 });
    }
  }
  return out;
})();

/**
 * Where `progress` sits on the level row: the last milestone at or below it
 * (ascension first, then level), and whether it is exactly that milestone.
 */
export function levelMilestonePosition(progress: RosterProgress): {
  reached: number;
  exact: boolean;
} {
  const { level, ascension } = clampLevelToAscension(
    progress.level,
    progress.ascension,
  );
  let reached = 0;
  LEVEL_MILESTONES.forEach((m, i) => {
    if (
      m.ascension < ascension ||
      (m.ascension === ascension && m.level <= level)
    ) {
      reached = i;
    }
  });
  const hit = LEVEL_MILESTONES[reached]!;
  return {
    reached,
    exact: hit.level === level && hit.ascension === ascension,
  };
}

/** Jump to a milestone; `null` when already there. */
export function progressAtMilestone(
  progress: RosterProgress,
  milestone: LevelMilestone,
): RosterProgress | null {
  if (
    progress.level === milestone.level &&
    progress.ascension === milestone.ascension
  ) {
    return null;
  }
  return {
    ...progress,
    level: milestone.level,
    ascension: milestone.ascension,
    talents: { ...progress.talents },
    weapon: progress.weapon,
  };
}

/**
 * Apply a typed exact level, moving ascension only as far as needed: keep it
 * if the level fits (between the previous cap and this one), else the lowest
 * ascension that unlocks it, or the highest that the level has passed.
 * `null` for empty / non-numeric text or no change.
 */
export function progressWithExactLevel(
  progress: RosterProgress,
  text: string,
): RosterProgress | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const raw = Number(trimmed);
  if (!Number.isFinite(raw)) return null;
  const level = Math.max(1, Math.min(levelCapForAscension(MAX_ASCENSION), Math.round(raw)));
  const floorOf = (a: number) => (a === 0 ? 1 : levelCapForAscension(a - 1));
  let ascension = progress.ascension;
  if (level > levelCapForAscension(ascension) || level < floorOf(ascension)) {
    ascension = 0;
    while (levelCapForAscension(ascension) < level) ascension++;
  }
  if (level === progress.level && ascension === progress.ascension) return null;
  return {
    ...progress,
    level,
    ascension,
    talents: { ...progress.talents },
    weapon: progress.weapon,
  };
}
