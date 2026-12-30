/**
 * Build Audit list-and-detail view: which rows a filter shows, which one is
 * selected, and the short labels the slim queue rows and the detail panel
 * read. Grading itself lives in `audit-grades.ts`.
 */

import type {
  AccountBuildAdviceKind,
  AccountBuildAdviceStep,
} from "#lib/roster/account-build-grade.js";
import {
  artifactChips,
  type ArtifactAudit,
} from "#lib/roster/artifact-audit.js";
import {
  TALENT_SLOT_LABELS,
  talentOrder,
} from "#lib/characters/character-builds.js";
import {
  openCrown,
  type TalentCrown,
} from "#lib/investment/upgrade-priority.js";
import { UNCROWNED_TALENT_MAX } from "#lib/planner/planner-targets.js";
import type { CharacterOwned } from "#lib/definitions.js";
import type { CharacterIndex, TalentSlot } from "#lib/types/investment.js";
import type { AuditRow } from "#lib/roster/audit-grades.js";

/** Summary tiles double as the list filter; `next` is the default view. */
export const AUDIT_FILTERS = [
  "next",
  "levels",
  "artifacts",
  "done",
  "ignored",
] as const;
export type AuditFilter = (typeof AUDIT_FILTERS)[number];

/**
 * Filters on offer. Without artifact checks Build next holds only level,
 * talent and weapon gaps, so "levels" would list the same rows twice. Ignored shows once it has someone.
 */
export function auditFilters(
  artifactChecks: boolean,
  hasIgnored: boolean,
): readonly AuditFilter[] {
  return AUDIT_FILTERS.filter((id) => {
    if (id === "ignored") return hasIgnored;
    return artifactChecks || id === "next" || id === "done";
  });
}

export const AUDIT_FILTER_LABEL: Record<AuditFilter, string> = {
  next: "Build next",
  levels: "Levels & talents",
  artifacts: "Artifacts",
  done: "On track",
  ignored: "Ignored",
};

/** Below a level, talent or weapon target (the grade's own bucket). */
export function needsLevels(row: Pick<AuditRow, "grade">): boolean {
  return row.grade.bucket === "needs_work";
}

/** Artifacts flagged by the artifact audit. */
export function needsArtifacts(row: Pick<AuditRow, "artifacts">): boolean {
  return row.artifacts?.needsAttention === true;
}

/** Rows a filter lists. Levels and Artifacts are subsets of Build next, in its order. */
export function auditFilterRows(
  filter: Exclude<AuditFilter, "ignored">,
  buildNext: readonly AuditRow[],
  onTrack: readonly AuditRow[],
): readonly AuditRow[] {
  switch (filter) {
    case "next":
      return buildNext;
    case "levels":
      return buildNext.filter(needsLevels);
    case "artifacts":
      return buildNext.filter(needsArtifacts);
    case "done":
      return onTrack;
  }
}

export function auditFilterCounts(
  buildNext: readonly AuditRow[],
  onTrack: readonly AuditRow[],
  ignored: number,
): Record<AuditFilter, number> {
  return {
    next: buildNext.length,
    levels: buildNext.filter(needsLevels).length,
    artifacts: buildNext.filter(needsArtifacts).length,
    done: onTrack.length,
    ignored,
  };
}

/** Someone in a list; `row` is null for an ignored character. */
export type AuditListItem = {
  nameId: string;
  character: CharacterOwned;
  row: AuditRow | null;
};

/**
 * Owned characters the audit checks, and the ignored ones by name. Grading
 * only `checked` makes ignoring someone the same as not owning them.
 */
export function splitIgnored(
  owned: readonly CharacterOwned[],
  ignored: ReadonlySet<string>,
): { checked: CharacterOwned[]; ignored: CharacterOwned[] } {
  const nameOf = (c: CharacterOwned) => c.name ?? c.name_id;
  return {
    checked: owned.filter((c) => !ignored.has(c.name_id)),
    ignored: owned
      .filter((c) => ignored.has(c.name_id))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b))),
  };
}

/**
 * The row the detail shows: the requested one when the list has it, else the
 * first. A stale `?c=` (character now on track, or filtered out) falls back
 * instead of showing a character the list doesn't.
 */
export function auditSelectedRow<T extends { nameId: string }>(
  rows: readonly T[],
  requested: string | null,
): T | null {
  if (requested) {
    const hit = rows.find((row) => row.nameId === requested);
    if (hit) return hit;
  }
  return rows[0] ?? null;
}

/** Same format as the tier list: whole percent from 10%, one decimal below. */
export function auditUsageLabel(usage: number | undefined): string | null {
  if (usage == null || !(usage > 0)) return null;
  return `${usage.toFixed(usage >= 10 ? 0 : 1)}%`;
}

export type AuditRowTag =
  | { text: string; tone: "strong" | "mild" | "plain" }
  /** Only required crowns are left: the best one, and how many there are. */
  | { crown: TalentCrown; count: number };

/**
 * At most two tags for a queue row: how many level/talent steps (or, when only
 * required crowns are left, a crown marker), and the artifact
 * problem in a word or two. The detail panel has the numbers.
 */
export function auditRowTags(
  row: Pick<AuditRow, "grade" | "artifacts"> &
    Partial<Pick<AuditRow, "builds">>,
): AuditRowTag[] {
  const tags: AuditRowTag[] = [];
  const steps = row.grade.adviceSteps.length;
  const crownTag = auditCrownTag(row.grade.adviceSteps, row.builds);
  if (crownTag) {
    tags.push(crownTag);
  } else if (steps > 0) {
    tags.push({
      text: `${steps} ${steps === 1 ? "level step" : "level steps"}`,
      tone: "plain",
    });
  } else if (needsLevels(row)) {
    tags.push({ text: "Below targets", tone: "plain" });
  }
  const artifactTag = auditArtifactTag(row.artifacts);
  if (artifactTag) tags.push(artifactTag);
  return tags;
}

const STEP_TALENT_SLOT: Partial<Record<AccountBuildAdviceKind, TalentSlot>> = {
  normal: "auto",
  skill: "skill",
  burst: "burst",
};

export function isTalentStep({
  kind,
}: Pick<AccountBuildAdviceStep, "kind">): boolean {
  return STEP_TALENT_SLOT[kind] !== undefined;
}

/** The same steps with the talents, in their places, most important first. */
export function auditStepOrder<T extends Pick<AccountBuildAdviceStep, "kind">>(
  steps: readonly T[],
  builds: CharacterIndex | null | undefined,
): T[] {
  const order = talentOrder(builds);
  const place = (step: T) => order.indexOf(STEP_TALENT_SLOT[step.kind]!);
  const talents = steps
    .filter(isTalentStep)
    .sort((a, b) => place(a) - place(b));
  return steps.map((step) => (isTalentStep(step) ? talents.shift()! : step));
}

/** The crown still open on a talent, required or optional; null otherwise. */
export function auditStepCrown(
  step: Pick<AccountBuildAdviceStep, "kind" | "current">,
  builds: CharacterIndex | null | undefined,
): TalentCrown | null {
  const slot = STEP_TALENT_SLOT[step.kind];
  return slot ? openCrown(builds, slot, step.current) : null;
}

/** The best crown when every remaining step is a talent waiting at 9. */
function auditCrownTag(
  steps: readonly AccountBuildAdviceStep[],
  builds: CharacterIndex | null | undefined,
): AuditRowTag | null {
  let best: TalentCrown | null = null;
  for (const step of steps) {
    const crown = auditStepCrown(step, builds);
    if (!crown || step.current < UNCROWNED_TALENT_MAX) return null;
    if (!best || crown.gain > best.gain) best = crown;
  }
  return best && { crown: best, count: steps.length };
}

function auditArtifactTag(audit: ArtifactAudit | null): AuditRowTag | null {
  if (!audit?.needsAttention) return null;
  const problems = artifactChips(audit).filter((chip) => chip.tone !== "ok");
  if (problems.length === 0) return null;
  const tone = problems.some((chip) => chip.tone !== "mild")
    ? "strong"
    : "mild";
  if (problems.length === 1) return { text: problems[0].text, tone };
  return { text: `Artifacts · ${problems.length} issues`, tone };
}

/** Tile labels: short enough for one line beside "80 → 90" on a phone. */
const STEP_LABEL: Record<AccountBuildAdviceKind, string> = {
  level: "Level",
  ascension: "Asc.",
  normal: TALENT_SLOT_LABELS.auto,
  skill: TALENT_SLOT_LABELS.skill,
  burst: TALENT_SLOT_LABELS.burst,
  weapon_level: "Wpn",
  weapon_ascension: "Wpn asc.",
};

/** Full names, for screen readers. */
const STEP_NAME: Record<AccountBuildAdviceKind, string> = {
  level: "Level",
  ascension: "Ascension",
  normal: "Normal Attack",
  skill: "Elemental Skill",
  burst: "Elemental Burst",
  weapon_level: "Weapon level",
  weapon_ascension: "Weapon ascension",
};

/** Scale each bar is drawn against; a higher target stretches it. */
const STEP_SCALE: Record<AccountBuildAdviceKind, number> = {
  level: 90,
  ascension: 6,
  normal: 10,
  skill: 10,
  burst: 10,
  weapon_level: 90,
  weapon_ascension: 6,
};

export type AuditStepMeter = {
  kind: AccountBuildAdviceKind;
  label: string;
  /** Unabbreviated label. */
  name: string;
  current: number;
  target: number;
  /** Bar fill for the current value, 0–100. */
  currentPct: number;
  /** Where the target sits on the same bar, 0–100. */
  targetPct: number;
  reached: boolean;
};

export function auditStepMeter(step: AccountBuildAdviceStep): AuditStepMeter {
  const scale = Math.max(STEP_SCALE[step.kind], step.target, step.current, 1);
  const pct = (value: number) =>
    Math.round((Math.max(0, Math.min(value, scale)) / scale) * 100);
  return {
    kind: step.kind,
    label: STEP_LABEL[step.kind],
    name: STEP_NAME[step.kind],
    current: step.current,
    target: step.target,
    currentPct: pct(step.current),
    targetPct: pct(step.target),
    reached: step.current >= step.target,
  };
}
