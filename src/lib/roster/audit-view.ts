/**
 * Build Audit list-and-detail view: which rows a filter shows, which one is
 * selected, and the short labels the slim queue rows and the detail panel
 * read. Grading itself lives in `audit-grades.ts`.
 */

import type {
  AccountBuildAdviceKind,
  AccountBuildAdviceStep,
} from "#lib/roster/account-build-grade.js";
import { artifactChips, type ArtifactAudit } from "#lib/roster/artifact-audit.js";
import type { AuditRow } from "#lib/roster/audit-grades.js";

/** Summary tiles double as the list filter; `next` is the default view. */
export const AUDIT_FILTERS = ["next", "levels", "artifacts", "done"] as const;
export type AuditFilter = (typeof AUDIT_FILTERS)[number];

export const AUDIT_FILTER_LABEL: Record<AuditFilter, string> = {
  next: "Build next",
  levels: "Levels & talents",
  artifacts: "Artifacts",
  done: "On track",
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
  filter: AuditFilter,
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
): Record<AuditFilter, number> {
  return {
    next: buildNext.length,
    levels: buildNext.filter(needsLevels).length,
    artifacts: buildNext.filter(needsArtifacts).length,
    done: onTrack.length,
  };
}

/**
 * The row the detail shows: the requested one when the list has it, else the
 * first. A stale `?c=` (character now on track, or filtered out) falls back
 * instead of showing a character the list doesn't.
 */
export function auditSelectedRow(
  rows: readonly AuditRow[],
  requested: string | null,
): AuditRow | null {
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

export type AuditRowTag = { text: string; tone: "strong" | "mild" | "plain" };

/**
 * At most two tags for a queue row: how many level/talent steps, and the
 * artifact problem in a word or two. The detail panel has the numbers.
 */
export function auditRowTags(
  row: Pick<AuditRow, "grade" | "artifacts">,
): AuditRowTag[] {
  const tags: AuditRowTag[] = [];
  const steps = row.grade.adviceSteps.length;
  if (steps > 0) {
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

function auditArtifactTag(audit: ArtifactAudit | null): AuditRowTag | null {
  if (!audit?.needsAttention) return null;
  const problems = artifactChips(audit).filter((chip) => chip.tone !== "ok");
  if (problems.length === 0) return null;
  const tone = problems.some((chip) => chip.tone !== "mild") ? "strong" : "mild";
  if (problems.length === 1) return { text: problems[0].text, tone };
  return { text: `Artifacts · ${problems.length} issues`, tone };
}

const STEP_LABEL: Record<AccountBuildAdviceKind, string> = {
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
    current: step.current,
    target: step.target,
    currentPct: pct(step.current),
    targetPct: pct(step.target),
    reached: step.current >= step.target,
  };
}
